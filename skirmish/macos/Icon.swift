import CoreGraphics
import Foundation
import ImageIO
import UniformTypeIdentifiers

let size = 1024
let space = CGColorSpace(name: CGColorSpace.sRGB)!
let context = CGContext(
    data: nil, width: size, height: size, bitsPerComponent: 8,
    bytesPerRow: size * 4, space: space, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue
)!

func color(_ value: UInt32, alpha: CGFloat = 1) -> CGColor {
    CGColor(
        red: CGFloat((value >> 16) & 255) / 255,
        green: CGFloat((value >> 8) & 255) / 255,
        blue: CGFloat(value & 255) / 255,
        alpha: alpha
    )
}

func diamond(_ radius: CGFloat) -> CGPath {
    let shape = CGMutablePath()
    shape.move(to: CGPoint(x: 512, y: 512 + radius))
    shape.addLine(to: CGPoint(x: 512 + radius, y: 512))
    shape.addLine(to: CGPoint(x: 512, y: 512 - radius))
    shape.addLine(to: CGPoint(x: 512 - radius, y: 512))
    shape.closeSubpath()
    return shape
}

let backing = CGPath(roundedRect: CGRect(x: 78, y: 78, width: 868, height: 868),
                     cornerWidth: 192, cornerHeight: 192, transform: nil)
context.saveGState()
context.addPath(backing)
context.clip()
let gradient = CGGradient(colorsSpace: space, colors: [color(0x3a4a34), color(0x131b16)] as CFArray,
                          locations: [0, 1])!
context.drawLinearGradient(gradient, start: CGPoint(x: 180, y: 850), end: CGPoint(x: 840, y: 120),
                           options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
context.restoreGState()

context.setStrokeColor(color(0xb39158))
context.setLineWidth(7)
context.addPath(backing)
context.strokePath()

context.setFillColor(color(0x1c251e))
context.addPath(diamond(305))
context.fillPath()
context.setStrokeColor(color(0x8e7547))
context.setLineWidth(9)
context.addPath(diamond(305))
context.strokePath()
context.setStrokeColor(color(0xd7b779))
context.setLineWidth(5)
context.addPath(diamond(266))
context.strokePath()

let crest = CGMutablePath()
crest.move(to: CGPoint(x: 512, y: 689))
crest.addQuadCurve(to: CGPoint(x: 689, y: 512), control: CGPoint(x: 548, y: 552))
crest.addQuadCurve(to: CGPoint(x: 512, y: 335), control: CGPoint(x: 548, y: 472))
crest.addQuadCurve(to: CGPoint(x: 335, y: 512), control: CGPoint(x: 476, y: 472))
crest.addQuadCurve(to: CGPoint(x: 512, y: 689), control: CGPoint(x: 476, y: 552))
crest.closeSubpath()
context.setShadow(offset: .zero, blur: 42, color: color(0xf7cb78, alpha: 0.4))
context.setFillColor(color(0xf1cd8f))
context.addPath(crest)
context.fillPath()

let output = URL(fileURLWithPath: CommandLine.arguments[1])
let encoder = CGImageDestinationCreateWithURL(output as CFURL, UTType.png.identifier as CFString, 1, nil)!
CGImageDestinationAddImage(encoder, context.makeImage()!, nil)
guard CGImageDestinationFinalize(encoder) else { exit(1) }
