import XCTest
@testable import SectorOneCore

final class AnalysisValidatorTests: XCTestCase {
    let validator = AnalysisValidator(context: Fixture.context, allowedCategoryCodes: Set(CategoryCatalog.all.map(\.code)))
    let transcript = "Pour le simulateur, le commandant Benali souhaite permuter sa séance du 22 décembre avec le commandant Amrani prévu le 24 décembre. Rappelle-moi trois jours avant."

    func json(category: String = "SIMULATEUR", dates: String = "[\"2026-12-22\", \"2026-12-24\"]", people: String = "[\"Cdt Benali\", \"Cdt Amrani\"]") -> String {
        """
        ```json
        {
          "memoTitle": "Permutation simulateur",
          "summary": "Demande de permutation entre deux pilotes.",
          "informationDate": null,
          "items": [{
            "kind": "ACTIONABLE",
            "title": "Permutation Benali / Amrani",
            "category": "\(category)",
            "subcategory": "Permutation",
            "people": \(people),
            "eventDates": \(dates),
            "eventTime": null,
            "deadline": null,
            "priority": "NORMAL",
            "status": "WAITING_CONFIRMATION",
            "tasks": [{"title": "Vérifier la disponibilité instructeur", "origin": "EXPLICIT", "dueDate": null},
                      {"title": "Informer les pilotes", "origin": "SUGGESTED", "dueDate": null}],
            "reminders": [{"type": "RELATIVE", "date": null, "time": null, "offsetDays": -3, "offsetHours": null,
                           "referenceDate": "2026-12-22", "requiresConfirmation": true}],
            "progress": null,
            "followUp": null,
            "possibleExistingCaseIDs": [],
            "requiresConfirmation": true,
            "ambiguities": ["Confirmer la date de référence du rappel."],
            "sourceExcerpt": "le commandant Benali souhaite permuter sa séance du 22 décembre avec le commandant Amrani prévu le 24 décembre"
          }]
        }
        ```
        """
    }

    func testReponseValide() throws {
        let r = try validator.decodeAndValidate(raw: json(), transcript: transcript)
        XCTAssertEqual(r.items.count, 1)
        XCTAssertEqual(r.items[0].tasks.count, 2)
        XCTAssertEqual(r.items[0].reminders[0].offsetDays, -3)
    }

    /// Test 13 : réponse invalide → rejet, aucun dossier.
    func testJSONInvalideRejete() {
        XCTAssertThrowsError(try validator.decodeAndValidate(raw: "Désolé, je ne peux pas.", transcript: transcript))
        XCTAssertThrowsError(try validator.decodeAndValidate(raw: "{\"memoTitle\": \"x\"}", transcript: transcript))
        XCTAssertThrowsError(try validator.decodeAndValidate(raw: json().replacingOccurrences(of: "NORMAL", with: "MEDIUM"), transcript: transcript))
        XCTAssertThrowsError(try validator.decodeAndValidate(raw: json(dates: "[\"22/12/2026\"]"), transcript: transcript))
    }

    func testDateInventeeSignalee() throws {
        let r = try validator.decodeAndValidate(raw: json(dates: "[\"2026-12-23\"]"), transcript: transcript)
        XCTAssertTrue(r.items[0].ambiguities.contains { $0.contains("23/12/2026") })
        XCTAssertTrue(r.items[0].requiresConfirmation)
    }

    func testNomInventeSignale() throws {
        let r = try validator.decodeAndValidate(raw: json(people: "[\"Cdt Benali\", \"Cdt Zerrouki\"]"), transcript: transcript)
        XCTAssertTrue(r.items[0].ambiguities.contains { $0.contains("Zerrouki") })
    }

    func testCategorieInconnueReclassee() throws {
        let r = try validator.decodeAndValidate(raw: json(category: "MAGIE"), transcript: transcript)
        XCTAssertEqual(r.items[0].category, CategoryCode.general)
    }

    func testDateHorsPlageRejetee() {
        XCTAssertThrowsError(try validator.decodeAndValidate(raw: json(dates: "[\"2035-01-01\"]"), transcript: transcript))
    }
}
