import SwiftUI
import SwiftData

/// Données de démonstration FICTIVES, clairement identifiées (badge « DÉMO »),
/// supprimables en un geste. Aucun pilote réel (§34, §41).
struct DemoDataView: View {
    @Environment(\.modelContext) private var context
    @State private var message: String?

    var body: some View {
        Form {
            Section {
                Button("Charger l'exemple du cahier des charges") { load() }
                Button("Charger un planning simulateur et des Line Checks fictifs") { loadPhase2() }
                Button("Supprimer toutes les données de démonstration", role: .destructive) { purge() }
            } footer: {
                Text("Charge un mémo texte fictif (exemple §10) puis lance l'analyse : la proposition doit être validée comme un vrai mémo. Tous les éléments créés portent le badge DÉMO.")
            }
            if let message { Section { Text(message) } }
        }
        .navigationTitle("Démonstration")
    }

    private func load() {
        let memo = Memo(sourceType: .text)
        memo.title = "Exemple fictif – plusieurs sujets"
        memo.rawTranscript = """
        Aujourd'hui, j'ai plusieurs choses à noter. Pour le simulateur, le commandant Benali souhaite permuter sa séance du 22 décembre avec le commandant Amrani prévu le 24 décembre. Il faut vérifier la disponibilité de l'instructeur et contacter la programmation. Rappelle-moi trois jours avant. Ensuite, je dois récupérer le Line Check du commandant Karim avant vendredi. Concernant le CRM, il faut confirmer l'instructeur pour le cours du 28 décembre. Et pour les vols d'évaluation, le commandant Ali a terminé son troisième vol. Il lui reste deux vols à programmer.
        """
        memo.correctedTranscript = memo.rawTranscript
        memo.processingStatus = .transcribed
        memo.isDemo = true
        context.insert(memo)
        try? context.save()
        Task {
            await MemoProcessor.shared.runAnalysis(memo, context: context, forceLocal: true)
            message = "Mémo de démonstration créé : ouvrez la Boîte de réception pour valider l'analyse."
        }
    }

    /// Données Phase 2 entièrement inventées (noms de l'alphabet OACI), marquées DÉMO.
    private func loadPhase2() {
        let cal = Calendar.current
        let start = cal.startOfDay(for: Date())
        let names = ["ALPHA Amine", "BRAVO Karim", "CHARLIE Sofiane", "DELTA Nadia", "ECHO Yacine", "FOXTROT Rachid", "GOLF Lina", "HOTEL Samir"]
        let statuses: [LineCheckStatus] = [.done, .scheduled, .scheduled, .toReschedule, .notReceived, .scheduled, .toSchedule, .toVerify]
        for (i, n) in names.enumerated() {
            let r = LineCheckRecord(name: n)
            r.populationRaw = i % 3 == 0 ? "FO" : "CDB"
            r.base = i == 5 ? "ORN" : "ALG"
            r.lastCheck = cal.date(byAdding: .month, value: -(10 + i % 3), to: start)
            r.plannedDate = statuses[i] == .toSchedule ? nil : cal.date(byAdding: .day, value: i * 3 - 4, to: start)
            r.status = statuses[i]
            r.isDemo = true
            context.insert(r)
        }
        let codes = ["PEQ 90 FBS 1", "PEQ 90 FBS 2", "PEQ 91 FBS 1", "CDB:ALPHA+FO:BRAVO", "PEQ 90 FBS 3", "PEQ 91 FBS 2", "PEQ 90 FFS 1", "CBTA CHARLIE+DELTA"]
        for (i, c) in codes.enumerated() {
            guard let code = SimSessionCode.parse(c) else { continue }
            let day = cal.date(byAdding: .day, value: i / 2 - 1, to: start)!
            let s = SimSessionRecord(day: day, slot: (i % 3) + 1, code: code, instructor: ["INSTR ROMEO", "INSTR SIERRA", "INSTR TANGO"][i % 3])
            s.isDemo = true
            context.insert(s)
        }
        try? context.save()
        message = "Line Checks et planning simulateur fictifs chargés (badge DÉMO)."
    }

    private func purge() {
        var count = 0
        for r in ((try? context.fetch(FetchDescriptor<LineCheckRecord>())) ?? []).filter(\.isDemo) { context.delete(r); count += 1 }
        for s in ((try? context.fetch(FetchDescriptor<SimSessionRecord>())) ?? []).filter(\.isDemo) { context.delete(s); count += 1 }
        let demoMemos = ((try? context.fetch(FetchDescriptor<Memo>())) ?? []).filter(\.isDemo)
        for memo in demoMemos {
            for c in memo.cases ?? [] {
                for t in c.tasks ?? [] { context.delete(t); count += 1 }
                for e in c.events ?? [] { context.delete(e); count += 1 }
                for r in CaseFactory.reminders(for: c, context: context) { NotificationService.shared.cancel(r); context.delete(r); count += 1 }
                context.delete(c); count += 1
            }
            context.delete(memo); count += 1
        }
        try? context.save()
        message = "\(count) élément(s) de démonstration supprimé(s)."
    }
}
