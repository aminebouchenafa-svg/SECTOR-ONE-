import XCTest
@testable import SectorOneCore

final class FrenchDateResolverTests: XCTestCase {
    let resolver = FrenchDateResolver(context: Fixture.context)

    func testDemainAvecHeure() {
        let r = resolver.findAll(in: "Appeler la programmation demain à 10 heures.")
        XCTAssertEqual(r.count, 1)
        XCTAssertEqual(r.first?.day, Fixture.day("2026-12-15"))
        XCTAssertEqual(r.first?.hour, 10)
        XCTAssertEqual(r.first?.minute, 0)
    }

    func testJourEtMoisSansAnnee() {
        let r = resolver.findAll(in: "la séance du 22 décembre")
        XCTAssertEqual(r.first?.day, Fixture.day("2026-12-22"))
        XCTAssertEqual(r.first?.qualifier, .event)
    }

    func testMoisPasseLointainBasculeAnneeSuivante() {
        // Le 5 janvier, dit le 14 décembre, désigne janvier 2027.
        XCTAssertEqual(resolver.resolveFirst(in: "le 5 janvier")?.day, Fixture.day("2027-01-05"))
    }

    func testDansTroisJours() {
        XCTAssertEqual(resolver.resolveFirst(in: "Rappelle-moi dans trois jours")?.day, Fixture.day("2026-12-17"))
        XCTAssertEqual(resolver.resolveFirst(in: "dans 2 semaines")?.day, Fixture.day("2026-12-28"))
    }

    func testVendrediEstUneEcheanceAvecNote() {
        let r = resolver.resolveFirst(in: "récupérer le document avant vendredi")
        XCTAssertEqual(r?.day, Fixture.day("2026-12-18"))
        XCTAssertEqual(r?.qualifier, .deadline)
        XCTAssertNotNil(r?.note)
    }

    func testVendrediProchainEstAmbigu() {
        // Test 8 du cahier des charges : date proposée + ambiguïté signalée.
        let r = resolver.resolveFirst(in: "vendredi prochain")
        XCTAssertEqual(r?.day, Fixture.day("2026-12-18"))
        XCTAssertEqual(r?.isAmbiguous, true)
    }

    func testHierEstUneDatePassee() {
        let r = resolver.findAll(in: "Hier, on m'a demandé de programmer une séance pour lundi prochain.")
        XCTAssertEqual(r.count, 2)
        XCTAssertEqual(r[0].day, Fixture.day("2026-12-13"))
        XCTAssertEqual(r[0].qualifier, .past)
        XCTAssertEqual(r[1].day, Fixture.day("2026-12-21"))
        XCTAssertTrue(r[1].isAmbiguous)
    }

    func testJourSeulDeplaceAu24() {
        XCTAssertEqual(resolver.resolveFirst(in: "Finalement, la séance est déplacée au 24.")?.day, Fixture.day("2026-12-24"))
    }

    func testJourSeulPasseBasculeMoisSuivant() {
        let r = resolver.resolveFirst(in: "on se voit le 3")
        XCTAssertEqual(r?.day, Fixture.day("2027-01-03"))
        XCTAssertEqual(r?.isAmbiguous, true)
    }

    func testFormatNumerique() {
        XCTAssertEqual(resolver.resolveFirst(in: "séance le 22/12")?.day, Fixture.day("2026-12-22"))
        XCTAssertEqual(resolver.resolveFirst(in: "contrôle du 03/02/2027")?.day, Fixture.day("2027-02-03"))
    }

    func testJourDeSemaineIncoherent() {
        // Le 22 décembre 2026 est un mardi.
        let r = resolver.resolveFirst(in: "lundi 22 décembre")
        XCTAssertEqual(r?.isAmbiguous, true)
    }

    func testDecalageEnHeuresNEstPasUneHeure() {
        XCTAssertTrue(resolver.findAll(in: "rappelle-moi deux heures avant").isEmpty)
    }

    func testDateInexistanteRejetee() {
        XCTAssertNil(DayDate(year: 2027, month: 2, day: 30))
        XCTAssertNil(DayDate(iso: "2026-13-01"))
        XCTAssertNil(DayDate(iso: "22/12/2026"))
    }
}
