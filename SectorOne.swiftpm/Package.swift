// swift-tools-version: 5.9

// SECTOR ONE — application iPhone / iPad au format Swift Playgrounds.
// Ouvrir ce dossier « SectorOne.swiftpm » avec l'app Swift Playgrounds (iPad) — ou Xcode sur Mac.
// Ce fichier est géré par Swift Playgrounds : modifiez-le avec précaution.

import PackageDescription
import AppleProductTypes

let package = Package(
    name: "SECTOR ONE",
    platforms: [
        .iOS("17.0")
    ],
    products: [
        .iOSApplication(
            name: "SECTOR ONE",
            targets: ["AppModule"],
            bundleIdentifier: "com.sectorone.app",
            teamIdentifier: "",
            displayVersion: "0.3",
            bundleVersion: "1",
            appIcon: .asset("AppIcon"),
            accentColor: .asset("AccentColor"),
            supportedDeviceFamilies: [
                .pad,
                .phone
            ],
            supportedInterfaceOrientations: [
                .portrait,
                .landscapeRight,
                .landscapeLeft,
                .portraitUpsideDown(.when(deviceFamilies: [.pad]))
            ],
            capabilities: [
                .microphone(purposeString: "SECTOR ONE utilise le micro uniquement lorsque vous touchez le bouton d'enregistrement, pour vos mémos vocaux. Aucun appel téléphonique n'est enregistré."),
                .speechRecognition(purposeString: "La reconnaissance vocale transforme vos mémos en texte, sur l'appareil par défaut."),
                .faceID(purposeString: "Face ID protège l'accès à vos informations professionnelles."),
                .photoLibrary(purposeString: "Pour joindre une image à une note.")
            ],
            appCategory: .productivity
        )
    ],
    targets: [
        .executableTarget(
            name: "AppModule",
            path: "."
        )
    ]
)
