// macOS · swift scripts/compare.swift reference.png initial.png current.png output.png
// The five windows follow the gaps in the drawing. Nothing is fitted per body part.
import AppKit
import ImageIO
import UniformTypeIdentifiers

let side = 512
let space = CGColorSpace(name: CGColorSpace.sRGB)!
let format = CGImageAlphaInfo.premultipliedLast.rawValue
let ice = SIMD4<UInt8>(210, 229, 255, 255)
typealias Pixel = SIMD4<UInt8>
let args = CommandLine.arguments
guard args.count == 5 else {
    fatalError("Provide a reference, original render, current render and new output path.")
}

struct Image {
    let pixels: [Pixel]
    init(_ path: String) {
        let url = URL(fileURLWithPath: path)
        guard let src = CGImageSourceCreateWithURL(url as CFURL, nil),
            let im = CGImageSourceCreateImageAtIndex(src, 0, nil), im.width == 1536, im.height == 1024
        else { fatalError("Expected a 1536 × 1024 pose sheet at \(path)") }
        var data = [Pixel](repeating: ice, count: im.width * im.height)
        data.withUnsafeMutableBytes { buf in
            let ctx = CGContext(
                data: buf.baseAddress, width: im.width, height: im.height, bitsPerComponent: 8,
                bytesPerRow: im.width * 4, space: space, bitmapInfo: format)!
            ctx.draw(im, in: CGRect(x: 0, y: 0, width: im.width, height: im.height))
        }
        pixels = data
    }
}
let titles = ["正面", "侧面", "斜后", "扑跃", "打盹"]
let windows = [(0, 550), (483, 1035), (1024, 1536), (0, 529), (455, 1040)]
let ref = Image(args[1])
let first = Image(args[2])
let current = Image(args[3])
let count = side * side

func subject(_ image: Image, _ index: Int) -> [Pixel] {
    let (left, right) = windows[index]
    let top = index / 3 * 512
    let w = right - left
    // The two sheets have pale blue backgrounds and soft blue cast shadows.
    // Flood only from outside the outline so pale highlights stay inside the mask.
    var fg = [Bool](repeating: true, count: w * side)
    var queue = [Int]()
    func visit(_ i: Int) {
        if !fg[i] { return }
        let x = left + i % w
        let y = i / w
        let p = image.pixels[(top + y) * 1536 + x]
        let r = Int(p.x)
        let g = Int(p.y)
        let b = Int(p.z)
        if r >= 141 && r < 236 && g > 164 && b >= 211 && b > r && b - g < 72 {
            fg[i] = false
            queue.append(i)
        }
    }
    for x in 0..<w {
        visit(x)
        visit(w * (side - 1) + x)
    }
    for y in 0..<side {
        visit(y * w)
        visit(y * w + w - 1)
    }
    var n = 0
    while n < queue.count {
        let i = queue[n]
        n += 1
        if i % w != 0 { visit(i - 1) }
        if i % w != w - 1 { visit(i + 1) }
        if i >= w { visit(i - w) }
        if i < w * (side - 1) { visit(i + w) }
    }
    // Each overlapping window includes the full subject. Discard fragments
    // cut by its edges (neighbours) and tiny marks (<120 px, including the spark rays). Preserve the star.
    var seen = [Bool](repeating: false, count: fg.count)
    for i in fg.indices where fg[i] && !seen[i] {
        queue.removeAll(keepingCapacity: true)
        queue.append(i)
        seen[i] = true
        var pos = 0
        var clipped = false
        while pos < queue.count {
            let j = queue[pos]
            pos += 1
            if j % w == 0 || j % w == w - 1 || j < w || j >= (side - 1) * w { clipped = true }
            for other in [j - 1, j + 1, j - w, j + w]
            where other >= 0 && other < fg.count && !seen[other] && fg[other] {
                queue.append(other)
                seen[other] = true
            }
        }
        if clipped || queue.count < 120 {
            for j in queue { fg[j] = false }
        }
    }
    var x0 = w
    var y0 = side
    var x1 = 0
    var y1 = 0
    for i in fg.indices where fg[i] {
        x0 = min(x0, i % w)
        x1 = max(x1, i % w)
        y0 = min(y0, i / w)
        y1 = max(y1, i / w)
    }
    guard x1 > x0 && y1 > y0 else { fatalError("Empty subject") }
    let factor = Double(max(x1 - x0 + 1, y1 - y0 + 1)) / 460
    var pixels = [Pixel](repeating: .zero, count: count)
    for i in 0..<count {
        let x = Int(floor((Double(i % side) - 255.5) * factor + Double(x0 + x1 + 1) / 2))
        let y = Int(floor((Double(i / side) - 255.5) * factor + Double(y0 + y1 + 1) / 2))
        if x >= 0 && x < w && y >= 0 && y < side && fg[x + y * w] {
            pixels[i] = image.pixels[(top + y) * 1536 + left + x]
        }
    }
    print(
        "\(titles[index])  \(x0+left),\(y0+top) .. \(x1+left),\(y1+top)  \(x1-x0+1)×\(y1-y0+1)",
        terminator: "   ")
    return pixels
}
struct Comparison {
    let iou: Double
    let colorError: Double
    let pixels: [Pixel]
    init(_ a: [Pixel], _ b: [Pixel]) {
        var union = 0
        var both = 0
        var plot = [Pixel](repeating: .zero, count: count)
        // Pool 8 × 8 samples before taking RGB differences. This keeps a one-
        // pixel ink shift from dominating an otherwise faithful colour region.
        var error = 0.0
        for row in stride(from: 0, to: side, by: 8) {
            for col in stride(from: 0, to: side, by: 8) {
                var sum = SIMD4<Int32>.zero
                for y in row..<(row + 8) {
                    for x in col..<(col + 8) {
                        let i = y * side + x
                        let l = a[i].w > 0
                        let r = b[i].w > 0
                        if !l && !r { continue }
                        union += 1
                        sum &+= SIMD4<Int32>(clamping: l ? a[i] : ice) &- SIMD4<Int32>(clamping: r ? b[i] : ice)
                        if l && r {
                            both += 1
                            let d = Int(a[i].x) + Int(a[i].y) + Int(a[i].z)
                            let t = UInt8(133 + d / 9)
                            plot[i] = Pixel(t - 14, t, t + 24, 255)
                        } else {
                            plot[i] = l ? Pixel(244, 108, 94, 255) : Pixel(23, 169, 175, 255)
                        }
                    }
                }
                error += Double(abs(sum.x) + abs(sum.y) + abs(sum.z))
            }
        }
        iou = 100 * Double(both) / Double(union)
        colorError = error / (Double(union) * 3)
        pixels = plot
    }
}

let studies = (0..<5).map { i -> ([Pixel], [Pixel], [Pixel], Comparison, Comparison) in
    let a = subject(ref, i)
    let b = subject(first, i)
    let c = subject(current, i)
    let old = Comparison(a, b)
    let new = Comparison(a, c)
    print(
        String(format: "  IoU %.2f → %.2f   RGB %.2f → %.2f", old.iou, new.iou, old.colorError, new.colorError))
    return (a, b, c, old, new)
}
let average: (KeyPath<Comparison, Double>, Bool) -> Double = { key, latest in
    studies.map { (latest ? $0.4 : $0.3)[keyPath: key] }.reduce(0, +) / 5
}
print(
    String(
        format: "MEAN · IoU %.2f → %.2f   RGB %.2f → %.2f", average(\.iou, false), average(\.iou, true),
        average(\.colorError, false), average(\.colorError, true)))

let W = 1760
let H = 1680
let canvas = CGContext(
    data: nil, width: W, height: H, bitsPerComponent: 8, bytesPerRow: W * 4, space: space, bitmapInfo: format)!
let output = URL(fileURLWithPath: args[4])
guard !FileManager.default.fileExists(atPath: output.path) else { fatalError("Choose a new path.") }
NSGraphicsContext.current = NSGraphicsContext(cgContext: canvas, flipped: false)
func color(_ v: Int) -> NSColor {
    NSColor(
        srgbRed: CGFloat((v >> 16) & 255) / 255, green: CGFloat((v >> 8) & 255) / 255,
        blue: CGFloat(v & 255) / 255, alpha: 1)
}
func fill(_ x: Int, _ y: Int, _ w: Int, _ h: Int, _ tint: Int) {
    canvas.setFillColor(color(tint).cgColor)
    canvas.fill(CGRect(x: x, y: H - y - h, width: w, height: h))
}
func label(
    _ str: String, _ x: Int, _ y: Int, _ size: Int, _ tint: Int = 0x243862, _ strong: Bool = false,
    _ center: Bool = false
) {
    let font = NSFont.systemFont(ofSize: CGFloat(size), weight: strong ? .semibold : .regular)
    let s = NSAttributedString(string: str, attributes: [.font: font, .foregroundColor: color(tint)])
    s.draw(
        at: CGPoint(x: CGFloat(x) - (center ? s.size().width / 2 : 0), y: CGFloat(H - y) - s.size().height / 2))
}
func plot(_ pixels: [Pixel], _ x: Int, _ y: Int) {
    let img = pixels.withUnsafeBytes { p -> CGImage in
        let src = CGDataProvider(data: Data(p) as CFData)!
        return CGImage(
            width: side, height: side, bitsPerComponent: 8, bitsPerPixel: 32, bytesPerRow: side * 4,
            space: space, bitmapInfo: CGBitmapInfo(rawValue: format), provider: src, decode: nil,
            shouldInterpolate: true, intent: .defaultIntent)!
    }
    canvas.interpolationQuality = .high
    canvas.draw(img, in: CGRect(x: x - 155, y: H - y - 155, width: 310, height: 310))
}
fill(0, 0, W, H, 0xf6faff)
fill(0, 0, W, 148, 0x182e56)
label("大肥鱼   /   五姿对照", 48, 48, 35, 0xffffff, true)
label("同一张设定图  ·  去除浅蓝底和投影  ·  按外接框长边等比缩放，中心对齐", 48, 101, 21, 0xcaddf9)
let iou0 = average(\.iou, false)
let iou1 = average(\.iou, true)
let err0 = average(\.colorError, false)
let err1 = average(\.colorError, true)
label("平均轮廓交并比   ↑", 1120, 44, 21, 0xcaddf9, false, true)
label(String(format: "%.1f%%  →  %.1f%%", iou0, iou1), 1120, 94, 30, 0xffffff, true, true)
label("平均色块误差   ↓", 1510, 44, 21, 0xcaddf9, false, true)
label(String(format: "%.1f  →  %.1f", err0, err1), 1510, 94, 30, 0xffffff, true, true)
for (j, name) in ["2D 设定", "上轮 3D", "本轮 3D", "精修前", "精修后"].enumerated() {
    let mid = 347 + j * 273
    if j == 1 { fill(0, mid - 136, W, 273, 0xe9f2ff) }
    if j == 2 { fill(0, mid - 136, W, 273, 0xdcecff) }
    if j == 3 { fill(0, mid - 136, W, 1, 0xcad8ec) }
    label(name, 85, mid - (j > 2 ? 15 : 0), 24, 0x253965, true, true)
    if j > 2 { label("轮廓差", 85, mid + 23, 19, 0x667ca6, false, true) }
}
for (i, item) in studies.enumerated() {
    let x = 317 + i * 317
    label(titles[i], x, 186, 24, 0x253965, true, true)
    for (j, pic) in [item.0, item.1, item.2, item.3.pixels, item.4.pixels].enumerated() {
        plot(pic, x, 347 + j * 273)
    }
    label(String(format: "%.1f%%  →  %.1f%%", item.3.iou, item.4.iou), x, 1575, 22, 0x1e416b, true, true)
}
fill(0, 1604, W, 76, 0xe5efff)
fill(52, 1633, 18, 18, 0xf46c5e)
label("设定图独有", 82, 1641, 20)
fill(253, 1633, 18, 18, 0x17a9af)
label("模型独有", 283, 1641, 20)
fill(430, 1633, 18, 18, 0x9eafc7)
label("两者重合", 460, 1641, 20)
label("交并比 = 重合面积 ÷ 合并面积     /     色块误差 = 每 8 × 8 像素先取均值，再统计 RGB 绝对差（0–255）", 653, 1641, 19, 0x435b82)
let dest = CGImageDestinationCreateWithURL(output as CFURL, UTType.png.identifier as CFString, 1, nil)!
CGImageDestinationAddImage(dest, canvas.makeImage()!, nil)
guard CGImageDestinationFinalize(dest) else { fatalError("Cannot write comparison") }
