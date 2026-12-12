# Sécurité et confidentialité

| Exigence (§34) | Mise en œuvre Phase 1 |
|---|---|
| Pas d'enregistrement d'appels, micro volontaire | Micro activé seulement par `RecordingView` (geste). Aucune API d'appels utilisée. Pas d'écoute en arrière-plan (pas de mode audio d'arrière-plan déclaré). |
| Face ID / Touch ID, verrouillage automatique | `AppLock` (LocalAuthentication, repli code appareil), délai réglable (immédiat → 15 min). |
| Stockage sécurisé | Base et fichiers dans Application Support, protection de données iOS, exclus de la sauvegarde iCloud système. |
| Clés API | Trousseau, `kSecAttrAccessibleWhenUnlockedThisDeviceOnly`, jamais dans le code / UserDefaults / journaux. |
| Transmission IA transparente | Écran de consentement listant ce qui part et ce qui ne part jamais ; moteur et repli indiqués sur chaque mémo. |
| Pseudonymisation | `Anonymizer` : noms précédés d'un grade, noms connus, matricules → `[PERSONNE_n]`, `[MATRICULE_n]` ; correspondance conservée sur l'appareil. Option activée par défaut. |
| Documents internes | Jamais transmis (Phase 1 : aucun envoi de pièce jointe ni de document). |
| Journaux techniques | Aucun `print`/`os_log` de contenu professionnel. L'historique métier reste en base locale. |
| Cloud facultatif | CloudKit désactivé (`cloudKitDatabase: .none`), aucune capacité iCloud déclarée. |
| Reconnaissance vocale en ligne | Désactivée par défaut (sur l'appareil uniquement). |
| Sauvegarde / restauration / suppression | Export JSON (+ audio) via le sélecteur de fichiers ; restauration validée, en fusion ; suppression explicite avec confirmation. |
| Données d'exemple | Fictives, marquées DÉMO, supprimables. |

## Points à décider par l'utilisateur
- Activer ou non l'API Claude (envoi externe + coût).
- Activer ou non la reconnaissance vocale Apple en ligne si celle sur l'appareil n'est pas disponible.
- Protection de fichiers plus stricte (`complete`) : empêcherait de terminer un enregistrement écran verrouillé.

## Limites connues
- La sauvegarde exportée n'est pas chiffrée par l'application : la stocker dans un emplacement sûr (chiffrement prévu en Phase 3).
- Les notifications affichent le titre du dossier sur l'écran verrouillé selon les réglages iOS de l'utilisateur.
