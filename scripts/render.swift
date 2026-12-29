// Run from the project root on macOS. Draw directly from the same rig as the demo.
// swift scripts/render.swift <new path> --sheet | --face | --cast | --views | --expressions | --profile | --icon | --controller | --wardrobe | --plush [character-id]
// GIFs for the bilingual README: --train | --chain | --actions | --sixseven | --gamepad | --keyboard | --paw | --studio | --positions | --placement | --placement-en | --desktop | --desktop-en
import AppKit
import ImageIO
import UniformTypeIdentifiers
import WebKit

guard CommandLine.arguments.count >= 2 else { fatalError("Provide an output path.") }
let output = URL(fileURLWithPath: CommandLine.arguments[1])
let mode = CommandLine.arguments.dropFirst(2).first ?? "--plush"
let character = CommandLine.arguments.dropFirst(3).first ?? "deepseek"
guard character.range(of: "^[a-z0-9-]+$", options: .regularExpression) != nil else {
    fatalError("Invalid character ID")
}
let placement = mode == "--placement" || mode == "--placement-en"
let desktop = mode == "--desktop" || mode == "--desktop-en"
let single = ["--face", "--sheet", "--cast", "--expressions", "--views", "--profile", "--icon", "--controller", "--wardrobe"].contains(mode)
let frames = [
    "--plush": 225, "--train": 112, "--chain": 92, "--actions": 80, "--sixseven": 72,
    "--gamepad": 144, "--keyboard": 92, "--paw": 88, "--studio": 96, "--positions": 100,
    "--placement": 82, "--placement-en": 82, "--desktop": 84, "--desktop-en": 84,
]
guard single || frames[mode] != nil else { fatalError("Unknown render mode.") }
let fm = FileManager.default
guard !fm.fileExists(atPath: output.path) else { fatalError("Choose a new output path.") }
let steps = frames[mode] ?? 1
let delay = mode == "--plush" ? 0.04 : 0.05
let files = placement ? [] : [
    "character.js", "assets/motion.js", "assets/companions.js", "assets/plush.js", "assets/paint.js", "assets/gamepad.js", "assets/keyboard.js",
    "assets/settings.js", "assets/follower.js",
]
let source = try (files + (desktop ? ["desktop/overlay.js"] : []) + ["scripts/plush-preview.js"]).map {
    try String(contentsOfFile: $0, encoding: .utf8)
}.joined(separator: "\n")
let bootstrap = #"""
    Fuwa.selectCharacter('\#(character)');
    if(!Fuwa.plush.init())throw Error("WebGL 2 required");
    const surface=document.createElement("canvas"),c=surface.getContext("2d"),brush=Fuwa.painter(c);
    function drawImage(i,n,mode){
      switch(mode){
        case "--train":trainFrame(i,n);break;
        case "--chain":chainFrame(i);break;
        case "--actions":actionFrame(i,n);break;
        case "--sixseven":sixSevenFrame(i);break;
        case "--gamepad":controllerFrame(i,n);break;
        case "--keyboard":keyboardFrame(i,n);break;
        case "--paw":pawFrame(i,n);break;
        case "--studio":studioFrame(i,n);break;
        case "--positions":positionFrame(i,n);break;
        case "--sheet":plushSheet();break;
        case "--controller":controllerSheet();break;
        case "--wardrobe":wardrobeSheet();break;
        case "--face":facePaint();break;
        case "--profile":profileSheet();break;
        case "--cast":case "--views":case "--expressions":case "--icon": lineUp(mode);break;
        default:plushFrame(i,n);
      }
      return surface.toDataURL().split(",")[1];
    }
    """#
let app = NSApplication.shared
app.setActivationPolicy(.accessory)
final class Render: NSObject, WKNavigationDelegate {
    var step = 0
    let view: WKWebView = {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        return WKWebView(frame: NSRect(x: 0, y: 0, width: 900, height: 320), configuration: config)
    }()
    lazy var target = CGImageDestinationCreateWithURL(
        output as CFURL, UTType.gif.identifier as CFString, steps, nil)!
    func start() throws {
        if !single {
            CGImageDestinationSetProperties(
                target, [kCGImagePropertyGIFDictionary: [kCGImagePropertyGIFLoopCount: 0]] as CFDictionary)
        }
        view.navigationDelegate = self
        if desktop {
            let html = try String(contentsOfFile: "desktop/overlay.html", encoding: .utf8)
            view.setFrameSize(NSSize(width: 792, height: 398))
            view.loadHTMLString(html.components(separatedBy: "<script")[0] + "</html>", baseURL: nil)
        } else if placement {
            let page = URL(fileURLWithPath: "index.html")
            view.setFrameSize(NSSize(width: 1080, height: 848))
            view.loadFileURL(page, allowingReadAccessTo: page.deletingLastPathComponent())
        } else {
            view.loadHTMLString("<!doctype html><html lang='zh-CN'><body></body></html>", baseURL: nil)
        }
    }
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        view.evaluateJavaScript(placement || desktop ? source : source + "\n" + bootstrap) { _, error in
            if let error { fatalError(String(describing: error)) }
            self.draw()
        }
    }
    func drawPanel() {
        let fn = desktop ? "desktopFrame" : "placementFrame"
        let code = "\(fn)(\(step),\(steps),\(mode.hasSuffix("-en")))"
        view.evaluateJavaScript(code) { [self] result, error in
            guard let r = result as? [CGFloat], r.count == 4 else {
                fatalError(String(describing: error))
            }
            let capture = WKSnapshotConfiguration()
            capture.rect = CGRect(x: r[0], y: r[1], width: r[2], height: r[3])
            capture.afterScreenUpdates = true
            view.takeSnapshot(with: capture) { [self] frame, error in
                guard let image = frame?.cgImage(forProposedRect: nil, context: nil, hints: nil),
                    let buffer = CGContext(data: nil, width: Int(r[2]), height: Int(r[3]),
                        bitsPerComponent: 8, bytesPerRow: 0, space: CGColorSpaceCreateDeviceRGB(),
                        bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)
                else { fatalError(String(describing: error)) }
                buffer.interpolationQuality = .high
                buffer.draw(image, in: CGRect(origin: .zero, size: capture.rect.size))
                append(buffer.makeImage()!)
            }
        }
    }
    func draw() {
        if placement || desktop { drawPanel(); return }
        view.evaluateJavaScript("drawImage(\(step),\(steps),'\(mode)')") {
            [self] value, error in
            guard let result = value as? String, let data = Data(base64Encoded: result) else {
                fatalError(String(describing: error))
            }
            if single {
                try! data.write(to: output)
                print(output.path)
                exit(0)
            }
            let image = CGImageSourceCreateImageAtIndex(
                CGImageSourceCreateWithData(data as CFData, nil)!, 0, nil)!
            append(image)
        }
    }
    func append(_ image: CGImage) {
        let info = [kCGImagePropertyGIFDictionary: [kCGImagePropertyGIFDelayTime: delay]]
        CGImageDestinationAddImage(target, image, info as CFDictionary)
        step += 1
        if step == steps {
            guard CGImageDestinationFinalize(target) else { fatalError("GIF encoding failed") }
            print("\(steps) frames · \(output.path)")
            exit(0)
        }
        draw()
    }
}
let render = Render()
try render.start()
DispatchQueue.main.asyncAfter(deadline: .now() + 90) { fatalError("Renderer timed out.") }
app.run()
