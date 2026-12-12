import SwiftUI
import SwiftData
import SectorOneCore

/// Données de démonstration FICTIVES, clairement identifiées (badge « DÉMO »),
/// supprimables en un geste. Aucun pilote réel (§34, §41).
struct DemoDataView: View {
    @Environment(\.modelContext) private var context
    @State private var message: String?

    var body: some View {
        Form {
            Section {
                Button("Charger l'exemple du cahier des charges") { load() }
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

    private func purge() {
        var count = 0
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
