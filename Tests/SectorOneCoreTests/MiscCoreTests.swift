import XCTest
@testable import SectorOneCore

final class ReminderPlannerTests: XCTestCase {
    let planner = ReminderPlanner(timeZone: Fixture.algiers, defaultHour: 8, defaultMinute: 0)

    func components(_ d: Date) -> DateComponents {
        var cal = Calendar(identifier: .gregorian)
        cal.timeZone = Fixture.algiers
        return cal.dateComponents([.year, .month, .day, .hour, .minute], from: d)
    }

    /// Test 4 : séance le 22, rappel trois jours avant → 19 décembre à l'heure par défaut.
    func testRappelRelatifJMoins3() throws {
        let r = AnalysisReminder(type: .relative, offsetDays: -3, referenceDate: Fixture.day("2026-12-22"))
        let c = components(try XCTUnwrap(planner.triggerDate(for: r, fallbackReference: nil)))
        XCTAssertEqual([c.year, c.month, c.day, c.hour, c.minute], [2026, 12, 19, 8, 0])
    }

    func testUneHeureAvant() throws {
        let r = AnalysisReminder(type: .relative, offsetHours: -1, referenceDate: Fixture.day("2026-12-22"))
        let c = components(try XCTUnwrap(planner.triggerDate(for: r, fallbackReference: nil, eventTime: "14:00")))
        XCTAssertEqual([c.day, c.hour], [22, 13])
    }

    func testRecalculApresDeplacement() {
        let old = Fixture.day("2026-12-19").date(hour: 8, timeZone: Fixture.algiers)
        let new = planner.recompute(oldTrigger: old, oldReference: Fixture.day("2026-12-22"), newReference: Fixture.day("2026-12-24"))
        XCTAssertEqual(components(new).day, 21)
    }

    func testRetardCalculeSansStatut() {
        let past = Date(timeIntervalSinceNow: -3600)
        XCTAssertTrue(OverdueCalculator.isOverdue(dueDate: past, isOpen: true))
        XCTAssertFalse(OverdueCalculator.isOverdue(dueDate: past, isOpen: false))
        XCTAssertEqual(OverdueCalculator.horizon(for: Date(timeIntervalSinceNow: 2 * 86_400)), .next3d)
    }
}

final class AnonymizerTests: XCTestCase {
    func testPseudonymisationEtRestauration() {
        let anonymizer = Anonymizer(knownNames: ["Karim"])
        let (text, mapping) = anonymizer.anonymize("Le commandant Benali et Karim, matricule 458812, en 2026.")
        XCTAssertFalse(text.contains("Benali"))
        XCTAssertFalse(text.contains("Karim"))
        XCTAssertFalse(text.contains("458812"))
        XCTAssertTrue(text.contains("2026"), "les années ne sont pas des matricules")
        XCTAssertEqual(anonymizer.restore(text, mapping: mapping), "Le commandant Benali et Karim, matricule 458812, en 2026.")
    }

    func testGradeSansNomPropre() {
        let (text, _) = Anonymizer().anonymize("Ajoute ça au dossier du commandant concerné.")
        XCTAssertEqual(text, "Ajoute ça au dossier du commandant concerné.")
    }
}

final class TextNormalizerTests: XCTestCase {
    func testAccentsEtFautes() {
        XCTAssertTrue(TextNormalizer.fuzzyContains("Récupération du Line Check", query: "recuperation"))
        XCTAssertTrue(TextNormalizer.fuzzyContains("Permutation Benali / Amrani", query: "benalli"))
        XCTAssertFalse(TextNormalizer.fuzzyContains("Permutation Benali", query: "CRM"))
    }

    func testCorrectionDictionnaire() {
        let corrected = AviationDictionary.correct("récupérer le line chèque du commandant", variants: AviationDictionary.defaultVariants)
        XCTAssertEqual(corrected, "récupérer le Line Check du commandant")
    }
}

final class CaseMatcherTests: XCTestCase {
    /// §12 : un nouveau mémo sur une permutation existante propose le dossier.
    func testProposeDossierExistant() {
        let existing = [
            CaseSnapshot(id: "A", title: "Permutation Benali / Amrani", category: CategoryCode.simulator, people: ["Cdt Benali", "Cdt Amrani"], status: .waitingConfirmation),
            CaseSnapshot(id: "B", title: "Confirmation instructeur CRM", category: CategoryCode.groundCourses, people: [], status: .todo)
        ]
        let item = AnalysisItem(title: "Permutation Benali", category: CategoryCode.simulator, subcategory: "Permutation", people: ["Cdt Benali"])
        let matches = CaseMatcher.candidates(for: item, among: existing)
        XCTAssertEqual(matches.first?.caseID, "A")
        XCTAssertFalse(matches.contains { $0.caseID == "B" })
    }

    func testDossierClosIgnore() {
        let existing = [CaseSnapshot(id: "A", title: "Permutation Benali", category: CategoryCode.simulator, people: ["Cdt Benali"], status: .done)]
        let item = AnalysisItem(title: "Permutation Benali", category: CategoryCode.simulator, people: ["Cdt Benali"])
        XCTAssertTrue(CaseMatcher.candidates(for: item, among: existing).isEmpty)
    }
}

final class PipelineTests: XCTestCase {
    struct FailingEngine: LanguageModelEngine {
        var identifier = "fake"
        var displayName = "Moteur de test"
        var isExternal = true
        func availability() async -> EngineAvailability { .available }
        func complete(system: String, user: String, jsonSchema: String) async throws -> String { "pas du JSON" }
    }

    struct EchoEngine: LanguageModelEngine {
        var identifier = "echo"
        var displayName = "Écho"
        var isExternal = true
        let captured = Captured()
        final class Captured: @unchecked Sendable { var user = "" }
        func availability() async -> EngineAvailability { .available }
        func complete(system: String, user: String, jsonSchema: String) async throws -> String {
            captured.user = user
            throw URLError(.notConnectedToInternet)
        }
    }

    /// Test 13 : échec du moteur → aucun résultat issu de la réponse invalide ; repli local signalé.
    func testEchecMoteurBasculeSurAnalyseLocale() async {
        let outcome = await AnalysisPipeline(engine: FailingEngine()).run(
            AnalysisRequest(transcript: Fixture.fullExample, memoCreatedAt: Fixture.monday, timeZone: Fixture.algiers))
        XCTAssertTrue(outcome.usedFallback)
        XCTAssertEqual(outcome.engineIdentifier, "rules")
        XCTAssertEqual(outcome.result.items.count, 4)
    }

    /// §34 : pseudonymisation avant envoi externe.
    func testAnonymisationAvantEnvoiExterne() async {
        let engine = EchoEngine()
        _ = await AnalysisPipeline(engine: engine, anonymizeExternal: true).run(
            AnalysisRequest(transcript: "Le commandant Benali a fini.", memoCreatedAt: Fixture.monday, timeZone: Fixture.algiers))
        XCTAssertFalse(engine.captured.user.contains("Benali"))
        XCTAssertTrue(engine.captured.user.contains("[PERSONNE_1]"))
    }
}
