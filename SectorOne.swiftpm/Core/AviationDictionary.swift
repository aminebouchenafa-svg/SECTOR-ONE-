import Foundation

/// Dictionaire métier initial (§29). L'utilisateur peut l'enrichir
/// (noms, abréviations internes, services, variantes, synonymes).
/// Il alimente : les `contextualStrings` de la reconnaissance vocale Apple,
/// le prompt des moteurs IA et la correction de la transcription.
public enum AviationDictionary {
    public static let defaultTerms: [String] = [
        "Boeing 737", "B737", "NG", "MAX", "FSTD", "FFS", "QT", "ZFTT", "OPC", "LPC", "TRI", "TRE", "SFI", "SFE",
        "CRM", "SSP", "AEL", "LIFUS", "PL", "PNT", "Line Check", "FDM", "SOP", "FCOM", "FCTM", "OMD", "MANEX",
        "RNP", "LVP", "GRF", "BRNAV", "Cold Weather", "Hard Landing", "Long Touchdown", "Windshear",
        "Recurrent Training", "Remédiation", "Requalification", "Permutation", "Reprogrammation"
    ]

    /// Variantes fréquentes de la reconnaissance vocale → forme correcte.
    /// Appliquées en « correction linguistique sans modification du sens ».
    public static let defaultVariants: [String: String] = [
        "line chèque": "Line Check", "line chek": "Line Check", "lign check": "Line Check", "laine check": "Line Check",
        "life us": "LIFUS", "lifusse": "LIFUS", "z f t t": "ZFTT", "o p c": "OPC", "l p c": "LPC",
        "f s t d": "FSTD", "c r m": "CRM", "s s p": "SSP", "s o p": "SOP", "f c o m": "FCOM", "f d m": "FDM",
        "hard landing": "Hard Landing", "wind shear": "Windshear", "sept cent trente-sept": "737",
        "manex d": "MANEX D", "manex a": "MANEX A", "simu": "simulateur"
    ]

    /// Correction déterministe : remplace les variantes connues (insensible à la casse, mots entiers).
    public static func correct(_ text: String, variants: [String: String]) -> String {
        var output = text
        for (variant, canonical) in variants.sorted(by: { $0.key.count > $1.key.count }) {
            let pattern = "(?i)(?<![\\p{L}\\d])" + NSRegularExpression.escapedPattern(for: variant) + "(?![\\p{L}\\d])"
            guard let regex = try? NSRegularExpression(pattern: pattern) else { continue }
            output = regex.stringByReplacingMatches(in: output, range: NSRange(location: 0, length: (output as NSString).length),
                                                    withTemplate: NSRegularExpression.escapedTemplate(for: canonical))
        }
        return output
    }
}
