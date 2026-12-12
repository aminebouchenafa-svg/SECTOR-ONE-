import XCTest
@testable import SectorOneCore

final class RuleBasedAnalyzerTests: XCTestCase {
    let analyzer = RuleBasedAnalyzer(context: Fixture.context)

    /// Cahier des charges §10 : un seul mémo → quatre dossiers distincts.
    func testExempleCompletProduitQuatreDossiers() throws {
        let result = analyzer.analyze(Fixture.fullExample)
        XCTAssertEqual(result.items.count, 4, result.items.map(\.title).joined(separator: " | "))
        let byCat = Dictionary(grouping: result.items, by: \.category)

        let sim = try XCTUnwrap(byCat[CategoryCode.simulator]?.first)
        XCTAssertEqual(sim.title, "Permutation Benali / Amrani")
        XCTAssertEqual(sim.subcategory, "Permutation")
        XCTAssertEqual(sim.eventDates, [Fixture.day("2026-12-22"), Fixture.day("2026-12-24")])
        XCTAssertEqual(sim.status, .waitingConfirmation)
        XCTAssertEqual(sim.people, ["Cdt Benali", "Cdt Amrani"])
        let explicit = sim.tasks.filter { $0.origin == .explicit }.map(\.title)
        XCTAssertEqual(explicit, ["Vérifier la disponibilité de l'instructeur", "Contacter la programmation"])
        XCTAssertTrue(sim.tasks.contains { $0.origin == .suggested && $0.title == "Informer les pilotes" })
        let reminder = try XCTUnwrap(sim.reminders.first)
        XCTAssertEqual(reminder.type, .relative)
        XCTAssertEqual(reminder.offsetDays, -3)
        XCTAssertEqual(reminder.referenceDate, Fixture.day("2026-12-22"))
        XCTAssertTrue(sim.ambiguities.contains { $0.contains("date de référence") })

        let lc = try XCTUnwrap(byCat[CategoryCode.lineChecks]?.first)
        XCTAssertEqual(lc.title, "Récupération du Line Check du Cdt Karim")
        XCTAssertEqual(lc.tasks.first?.title, "Récupérer le Line Check du commandant Karim")
        XCTAssertEqual(lc.tasks.first?.dueDate, Fixture.day("2026-12-18"))
        XCTAssertEqual(lc.deadline, Fixture.day("2026-12-18"))
        XCTAssertEqual(lc.status, .todo)
        XCTAssertFalse(lc.ambiguities.isEmpty, "vendredi : date exacte à confirmer")

        let crm = try XCTUnwrap(byCat[CategoryCode.groundCourses]?.first)
        XCTAssertEqual(crm.title, "Confirmation instructeur CRM")
        XCTAssertEqual(crm.eventDates, [Fixture.day("2026-12-28")])
        XCTAssertEqual(crm.status, .waitingConfirmation)

        let eval = try XCTUnwrap(byCat[CategoryCode.evaluationFlights]?.first)
        XCTAssertEqual(eval.progress, AnalysisProgress(completed: 3, total: 5))
        XCTAssertEqual(eval.status, .inProgress)
        XCTAssertTrue(eval.tasks.contains { $0.title == "Programmer les 2 vols restants" && $0.origin == .explicit })
        XCTAssertEqual(eval.people, ["Cdt Ali"])
    }

    /// Test 2 : mémo simple.
    func testMemoSimple() throws {
        let result = analyzer.analyze("Simulateur, appeler la programmation demain à 10 heures.")
        let item = try XCTUnwrap(result.items.first)
        XCTAssertEqual(result.items.count, 1)
        XCTAssertEqual(item.category, CategoryCode.simulator)
        XCTAssertEqual(item.tasks.first?.title, "Appeler la programmation")
        XCTAssertEqual(item.tasks.first?.dueDate, Fixture.day("2026-12-15"))
        XCTAssertEqual(item.reminders.first?.date, Fixture.day("2026-12-15"))
        XCTAssertEqual(item.reminders.first?.time, "10:00")
        XCTAssertTrue(item.requiresConfirmation)
    }

    /// Test 15 : information sans action.
    func testInformationSansAction() throws {
        let result = analyzer.analyze("Note simplement cette information, je ne veux pas de rappel. La salle B sera repeinte en janvier.")
        XCTAssertTrue(result.items.allSatisfy { $0.reminders.isEmpty })
        XCTAssertTrue(result.items.allSatisfy { $0.tasks.isEmpty })
        XCTAssertFalse(result.items.isEmpty)
    }

    /// Test 6 / §17 : relance.
    func testRelance() throws {
        let result = analyzer.analyze("J'ai demandé à la programmation de confirmer la permutation du commandant Benali. Relance-moi dans deux jours si je n'ai pas reçu de réponse.")
        let item = try XCTUnwrap(result.items.first)
        XCTAssertEqual(item.kind, .followUp)
        XCTAssertEqual(item.followUp?.recipient, "La programmation")
        XCTAssertEqual(item.followUp?.followUpDate, Fixture.day("2026-12-16"))
        XCTAssertEqual(item.status, .waitingResponse)
        XCTAssertEqual(item.reminders.first?.type, .followUp)
    }

    func testAnnulation() throws {
        let item = try XCTUnwrap(analyzer.analyze("Simulateur : la séance du commandant Haddad du 22 décembre est annulée.").items.first)
        XCTAssertEqual(item.status, .cancelled)
        XCTAssertEqual(item.subcategory, "Annulation")
    }

    func testConsigneDeClassement() throws {
        let item = try XCTUnwrap(analyzer.analyze("Penser à vérifier le planning. Mets ça dans les simulateurs.").items.first)
        XCTAssertEqual(item.category, CategoryCode.simulator)
    }

    func testUrgence() throws {
        let item = try XCTUnwrap(analyzer.analyze("C'est urgent, il faut envoyer le compte rendu au directeur des opérations.").items.first)
        XCTAssertEqual(item.priority, .high)
    }

    func testTranscriptionVideNeProduitRien() {
        XCTAssertTrue(analyzer.analyze("   ").items.isEmpty)
    }

    func testLeResultatLocalPasseLaValidation() throws {
        let result = analyzer.analyze(Fixture.fullExample)
        let validator = AnalysisValidator(context: Fixture.context, allowedCategoryCodes: Set(CategoryCatalog.all.map(\.code)))
        XCTAssertNoThrow(try validator.validate(result, transcript: Fixture.fullExample))
    }
}
