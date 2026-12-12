import XCTest
@testable import SectorOneCore

// Données FICTIVES (noms inventés).

final class LineCheckRuleTests: XCTestCase {
    let rule = LineCheckRule()

    /// §3.4.5 : 12 mois calendaires à compter de la fin du mois du contrôle.
    func testEcheanceDouzeMoisFinDeMois() {
        XCTAssertEqual(rule.expiry(afterCheckOn: DayDate(iso: "2025-12-07")!), DayDate(iso: "2026-12-31")!)
        XCTAssertEqual(rule.expiry(afterCheckOn: DayDate(iso: "2026-01-31")!), DayDate(iso: "2027-01-31")!)
        XCTAssertEqual(rule.expiry(afterCheckOn: DayDate(iso: "2026-02-10")!), DayDate(iso: "2027-02-28")!)
    }

    /// Renouvellement dans les 3 derniers mois : la nouvelle validité court depuis l'ancienne échéance.
    func testRenouvellementDansLaFenetre() {
        let prev = DayDate(iso: "2026-12-31")!
        XCTAssertEqual(rule.renewalWindowStart(expiry: prev), DayDate(iso: "2026-10-01")!)
        XCTAssertEqual(rule.expiry(afterCheckOn: DayDate(iso: "2026-11-15")!, previousExpiry: prev), DayDate(iso: "2027-12-31")!)
        // Hors fenêtre : à compter de la fin du mois du contrôle.
        XCTAssertEqual(rule.expiry(afterCheckOn: DayDate(iso: "2026-08-15")!, previousExpiry: prev), DayDate(iso: "2027-08-31")!)
    }

    func testRegleNonValideeParDefaut() {
        XCTAssertFalse(rule.validatedByUser)
    }
}

final class LineCheckImportTests: XCTestCase {
    let ref = DayDate(iso: "2026-12-11")!

    func testLectureDesDates() {
        XCTAssertEqual(LineCheckDateParser.parse("03.12.26", reference: ref).date, DayDate(iso: "2026-12-03"))
        let q = LineCheckDateParser.parse("11.12 ?", reference: ref)
        XCTAssertEqual(q.date, DayDate(iso: "2026-12-11"))
        XCTAssertTrue(q.uncertain)
        XCTAssertNil(LineCheckDateParser.parse("—", reference: ref).date)
        let range = LineCheckDateParser.parse("06–07.12.26", reference: ref)
        XCTAssertEqual(range.date, DayDate(iso: "2026-12-07"))
        XCTAssertNotNil(range.note)
    }

    func testImportCSVEtCodes() {
        let csv = """
        N°;Matricule;Nom et prénom;Base;Dernier LC;Date LC / prévue;Statut;Observation
        1;10001;ALPHA Test;ALG;03.12.26;03.12.26;;LC pas… (bord coupé)
        2;10002;BRAVO Test;ALG;01.10.25;07.12.26;;
        3;10003;CHARLIE Test;ALG;07.12.25;11.12 ?;PP;PP (prévu le 11.12 ?)
        4;10004;DELTA Test;ORN;02.12.26;02.12.26;OK;
        5;·;ECHO Test;·;·;·;;Ajout manuel ; date à fixer
        6;10006;FOXTROT Test;ALG;12.11.26 ?;30.12.26;OK;OK indiqué pour une date future
        """
        let rows = LineCheckCSVImporter.parse(csv, reference: ref)
        XCTAssertEqual(rows.count, 6)
        XCTAssertEqual(rows.map(\.status), [.notReceived, .scheduled, .toReschedule, .done, .toSchedule, .done])
        XCTAssertNil(rows[4].employeeNumber)
        XCTAssertTrue(rows[2].plannedUncertain)
        XCTAssertTrue(rows[5].importWarnings.contains { $0.contains("date future") })
        let summary = LineCheckSummary(rows: rows)
        XCTAssertEqual(summary.count(.done), 2)
        XCTAssertEqual(summary.total, 6)
    }
}

final class SimulatorPlanningTests: XCTestCase {
    func testLectureDesCodes() {
        let a = SimSessionCode.parse("PEQ 35 FBS 2")
        XCTAssertEqual(a?.kind, .fbs); XCTAssertEqual(a?.crewNumber, 35); XCTAssertEqual(a?.lesson, 2)
        XCTAssertEqual(SimSessionCode.parse("PEQ 34 FFS  3")?.lesson, 3)
        XCTAssertEqual(SimSessionCode.parse("PEQ 36  SKT")?.kind, .skillTest)
        XCTAssertEqual(SimSessionCode.parse("PEQ 35 CLVO+RNAV")?.kind, .lvoRnav)
        XCTAssertEqual(SimSessionCode.parse("PEQ 34 FFS ZFTT")?.kind, .zftt)
        let crew = SimSessionCode.parse("CDB:ALPHA+FO:BRAVO")
        XCTAssertEqual(crew?.kind, .recurrent)
        XCTAssertEqual(crew?.participants, ["ALPHA", "BRAVO"])
        XCTAssertNil(SimSessionCode.parse("   "))
    }

    func testImportPlanningEtProgressionQT() {
        let csv = """
        DIMANCHE;2026-11-01;INSTR A;;INSTR B;
        ;;PEQ 33 FBS 1;CBTA ALPHA+BRAVO;PEQ 34 FBS 1;
        LUNDI;2026-11-02;INSTR C;;;
        ;;PEQ 33 FBS 2;;;
        """
        let entries = SimPlanningImporter.parse(csv, reference: DayDate(iso: "2026-11-01")!)
        XCTAssertEqual(entries.count, 4)
        XCTAssertEqual(entries.first?.instructor, "INSTR A")
        XCTAssertEqual(entries.first?.slot, 1)
        let sessions = entries.map { (day: $0.day, code: $0.code) }
        let p = QTSyllabus.progress(sessions: sessions, crew: 33, today: DayDate(iso: "2026-11-02")!)
        XCTAssertEqual(p.completedCount, 1)          // FBS 1 passé
        XCTAssertEqual(p.next?.id, "FBS2")           // FBS 2 aujourd'hui
        XCTAssertEqual(QTSyllabus.steps.count, 18)
    }
}
