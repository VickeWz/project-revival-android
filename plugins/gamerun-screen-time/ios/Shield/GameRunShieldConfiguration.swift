import ManagedSettings
import ManagedSettingsUI
import UIKit

// The GameRunShield extension (Shield Configuration Extension): what the child sees when a locked app
// or website opens on the iPhone. Apple draws this screen itself; the extension gives it GameRun's
// white, navy and silver look, the logo and words that say how to unlock (docs/iphone-screen-time.md).
// Without the extension iOS shows its own grey "Begränsad" screen, and everything else works the same.

class GameRunShieldConfiguration: ShieldConfigurationDataSource {
    private static let navy = UIColor(red: 11 / 255, green: 31 / 255, blue: 58 / 255, alpha: 1)
    private static let muted = UIColor(red: 91 / 255, green: 101 / 255, blue: 117 / 255, alpha: 1)

    override func configuration(shielding application: Application) -> ShieldConfiguration {
        shield(title: locked(application.localizedDisplayName))
    }

    override func configuration(shielding application: Application, in category: ActivityCategory) -> ShieldConfiguration {
        shield(title: locked(application.localizedDisplayName))
    }

    override func configuration(shielding webDomain: WebDomain) -> ShieldConfiguration {
        shield(title: webDomain.domain.map { "\($0) är låst" } ?? "Webbplatsen är låst")
    }

    override func configuration(shielding webDomain: WebDomain, in category: ActivityCategory) -> ShieldConfiguration {
        shield(title: webDomain.domain.map { "\($0) är låst" } ?? "Webbplatsen är låst")
    }

    private func locked(_ name: String?) -> String {
        guard let name = name, !name.isEmpty else { return "Appen är låst" }
        return "\(name) är låst"
    }

    private func shield(title: String) -> ShieldConfiguration {
        ShieldConfiguration(
            backgroundBlurStyle: nil,
            backgroundColor: .white,
            icon: GameRunShieldConfiguration.logo,
            title: ShieldConfiguration.Label(text: title, color: GameRunShieldConfiguration.navy),
            subtitle: ShieldConfiguration.Label(
                text: "Lås upp med din skärmtid i GameRun. Rör på dig eller gör uppgifter för att tjäna mer.",
                color: GameRunShieldConfiguration.muted
            ),
            primaryButtonLabel: ShieldConfiguration.Label(text: "Stäng", color: .white),
            primaryButtonBackgroundColor: GameRunShieldConfiguration.navy,
            secondaryButtonLabel: nil
        )
    }

    /// GameRun's logo (src/components/GameRunLogo.tsx), drawn here so the extension needs no image files:
    /// a ring with an arrow on a dark rounded square.
    private static let logo: UIImage = {
        let size = CGSize(width: 96, height: 96)
        return UIGraphicsImageRenderer(size: size).image { context in
            let scale = size.width / 348
            context.cgContext.scaleBy(x: scale, y: scale)
            UIColor(red: 10 / 255, green: 10 / 255, blue: 28 / 255, alpha: 1).setFill()
            UIBezierPath(roundedRect: CGRect(x: 0, y: 0, width: 348, height: 348), cornerRadius: 80).fill()

            UIColor.white.setStroke()
            let ring = UIBezierPath()
            ring.move(to: CGPoint(x: 173.5, y: 115.5))
            ring.addLine(to: CGPoint(x: 173.5, y: 81))
            // From the top, clockwise most of the way round, to the lower left of the ring.
            ring.addArc(
                withCenter: CGPoint(x: 173.5, y: 173.5),
                radius: 92.5,
                startAngle: -.pi / 2,
                endAngle: atan2(105.9 - 173.5, 110.4 - 173.5) + 2 * .pi,
                clockwise: true
            )
            ring.addLine(to: CGPoint(x: 168.25, y: 163.75))
            ring.lineWidth = 22.5
            ring.miterLimit = 10
            ring.stroke()

            UIColor.white.setFill()
            let arrow = UIBezierPath()
            arrow.move(to: CGPoint(x: 183.75, y: 138.25))
            arrow.addLine(to: CGPoint(x: 198.25, y: 193.75))
            arrow.addLine(to: CGPoint(x: 142.75, y: 179.25))
            arrow.close()
            arrow.lineWidth = 4
            arrow.lineJoinStyle = .round
            arrow.fill()
            arrow.stroke()
        }
    }()
}
