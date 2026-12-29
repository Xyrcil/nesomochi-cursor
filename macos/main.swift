import AppKit
import ApplicationServices
import Carbon.HIToolbox
import GameController
import QuartzCore
import WebKit

private let appName =
    Bundle.main.object(forInfoDictionaryKey: "CFBundleName") as? String
    ?? ProcessInfo.processInfo.processName
private typealias Preferences = [String: Any]

// The overlay owns defaults and validation. Keep the entire normalized object,
// including web-only bindings, when the status menu changes a single field.
private enum SettingsChange {
    case boot
    case save(Preferences)
    case patch(Preferences)
    case edit(Placement)
    case placed(Preferences, NSScreen?)
}

private enum Placement: String {
    case pet, keyboard, pad

    // Only accept normalized positions from the current editor. In
    // particular JSON booleans bridge to NSNumber as well.
    func patch(_ message: Preferences) -> Preferences? {
        func coordinate(_ field: String) -> Double? {
            guard let n = message[field] as? NSNumber, CFGetTypeID(n) != CFBooleanGetTypeID(),
                (0...1).contains(n.doubleValue)
            else { return nil }
            return n.doubleValue
        }
        guard message["target"] as? String == rawValue, let x = coordinate("x"), let y = coordinate("y")
        else { return nil }
        if self == .pet {
            return ["petPlacement": ["x": x, "y": y], "follow": false, "game": false]
        }
        return [rawValue + "Placement": ["fixed": true, "x": x, "y": y] as Preferences]
    }
}

private enum EditResult: String { case saved, cancel, error }

// The follow panel remains permanently click-through. Only this short-lived
// window can receive pointer drags and local editor keyboard shortcuts.
@MainActor
private final class PlacementWindow: NSWindow {
    let target: Placement
    let display: NSScreen
    let restoreMain: Bool
    var ready = false
    var browser: WKWebView? { contentView as? WKWebView }
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { true }

    init(target: Placement, on display: NSScreen, restoreMain: Bool) {
        self.target = target
        self.display = display
        self.restoreMain = restoreMain
        super.init(contentRect: display.frame, styleMask: .borderless, backing: .buffered, defer: false)
        animationBehavior = .none
        isReleasedWhenClosed = false
        isMovable = false
        isOpaque = false
        hasShadow = false
        backgroundColor = .clear
        ignoresMouseEvents = true
        level = .floating
        collectionBehavior = [.moveToActiveSpace, .fullScreenAuxiliary, .ignoresCycle, .stationary]
        setFrame(display.frame, display: false)
    }

    override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect { frameRect }
    override func performClose(_ sender: Any?) { close() }
    override func sendEvent(_ event: NSEvent) {
        // Esc must still dismiss a stalled web process.
        if event.type == .keyDown && event.keyCode == kVK_Escape { close(); return }
        super.sendEvent(event)
    }
}

private enum SettingsFile {
    private static var location: URL {
        URL.applicationSupportDirectory
            .appending(path: appName, directoryHint: .isDirectory)
            .appending(path: "settings.json")
    }
    static func load() throws -> Preferences? {
        guard FileManager.default.fileExists(atPath: location.path) else { return nil }
        guard (try location.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0) <= 65536,
            let value = try JSONSerialization.jsonObject(with: Data(contentsOf: location)) as? Preferences
        else { throw CocoaError(.fileReadCorruptFile) }
        return value
    }
    static func save(_ value: Preferences) throws {
        let data = try JSONSerialization.data(withJSONObject: value)
        guard data.count <= 65536 else { throw CocoaError(.fileWriteUnknown) }
        try FileManager.default.createDirectory(
            at: location.deletingLastPathComponent(), withIntermediateDirectories: true)
        try data.write(to: location, options: .atomic)
    }
}

// Track deadlines in display time, independently of WebKit completion time.
// A 90 Hz limit on a 120 Hz screen should consume three of every four ticks.
private struct FramePacer {
    private(set) var rate = 0
    private var deadline = 0.0
    private var activeUntil = 0.0
    private var sleeping = false
    private var drawing = false
    private var requested = false

    mutating func activate(at time: Double) {
        activeUntil = max(activeUntil, time + 1.5)
    }

    mutating func rendered(_ action: String, at time: Double) {
        sleeping = action == "sleep"
        switch action {
        // A pinned keyboard reports "type" even with no keys down. Its
        // real activity is already accounted for by the input pulse.
        case "roll", "tap", "wave", "cheer", "dizzy", "wake", "nuzzle", "sixseven":
            activate(at: time)
        default: break
        }
    }

    func target(at time: Double, limit: Int, train: Bool) -> Int {
        if time < activeUntil { return limit }
        if sleeping { return min(limit, 10) }
        if time < activeUntil + 1 { return min(limit, 60) }
        return min(limit, train ? 15 : 30)
    }

    static func limit(_ preference: Int, display: Int) -> Int {
        min(preference > 0 ? preference : 120, display > 0 ? display : 60)
    }

    // Only the latest input is kept by the host. If a tick arrived while
    // drawing, the completion can issue the next call immediately.
    mutating func request(at stamp: Double, rate wanted: Int) -> Bool {
        if rate != wanted {
            rate = wanted
            deadline = stamp
        }
        let period = 1 / Double(rate)
        // A slightly early callback at the requested frequency must not
        // skip alternating frames. Keep the phase anchored to the deadline.
        let late = stamp + min(0.0015, period / 4) - deadline
        guard late >= 0 else { return false }
        deadline += (floor(late / period) + 1) * period
        if drawing {
            requested = true
            return false
        }
        drawing = true
        return true
    }

    mutating func finish() -> Bool {
        drawing = requested
        requested = false
        return drawing
    }

    mutating func discard() {
        // A WebKit call may still be in flight across a display change.
        requested = false
        rate = 0
    }
}

// Only the puppet must fit the display. The transparent margin around it
// often starts above the menu bar or spans two screens.
@MainActor
private final class PuppetPanel: NSPanel {
    static let compactSize = NSSize(width: 472, height: 472)
    override var canBecomeKey: Bool { false }
    override var canBecomeMain: Bool { false }

    // A train travels on a single click-through surface. Screen frames are
    // in points, including the offset of a display left of or above primary.
    @discardableResult
    func prepareViewport(for trainDisplay: NSRect?) -> Bool {
        let target = trainDisplay ?? NSRect(origin: frame.origin, size: Self.compactSize)
        guard frame != target else { return false }
        if isVisible { orderOut(nil) }
        setFrame(target, display: false, animate: false)
        return true
    }

    override func constrainFrameRect(_ frameRect: NSRect, to screen: NSScreen?) -> NSRect {
        frameRect
    }

    static func display(at point: NSPoint, in screens: [NSScreen]) -> NSScreen? {
        // AppKit's unflipped mouse-rect test includes maxY (the top pixel).
        // Prefer its half-open bounds on shared edges, then allow an exact
        // pointer position at the bottom or right of the last screen.
        screens.first { NSMouseInRect(point, $0.frame, false) }
            ?? screens.first {
                let r = $0.frame
                return (r.minX...r.maxX).contains(point.x) && (r.minY...r.maxY).contains(point.y)
            }
    }

    func place(left: CGFloat, top: CGFloat, on display: NSRect) {
        let current = frame
        let point = NSPoint(x: display.minX + left, y: display.maxY - top - current.height)
        if current.origin != point { setFrameOrigin(point) }
    }
}

// Physical switches in the same row order as Fuwa.keyboard.keys. Layout
// translation, input methods, characters and key events are never read.
private struct Keycaps {
    static let switches: [(Int, String)] = [
        (kVK_Escape, "Escape"), (kVK_ANSI_1, "Digit1"), (kVK_ANSI_2, "Digit2"),
        (kVK_ANSI_3, "Digit3"), (kVK_ANSI_4, "Digit4"), (kVK_ANSI_5, "Digit5"),
        (kVK_ANSI_6, "Digit6"), (kVK_ANSI_7, "Digit7"), (kVK_ANSI_8, "Digit8"),
        (kVK_ANSI_9, "Digit9"), (kVK_ANSI_0, "Digit0"), (kVK_ANSI_Minus, "Minus"),
        (kVK_ANSI_Equal, "Equal"), (kVK_Delete, "Backspace"),
        (kVK_Tab, "Tab"), (kVK_ANSI_Q, "KeyQ"), (kVK_ANSI_W, "KeyW"), (kVK_ANSI_E, "KeyE"),
        (kVK_ANSI_R, "KeyR"), (kVK_ANSI_T, "KeyT"), (kVK_ANSI_Y, "KeyY"), (kVK_ANSI_U, "KeyU"),
        (kVK_ANSI_I, "KeyI"), (kVK_ANSI_O, "KeyO"), (kVK_ANSI_P, "KeyP"),
        (kVK_ANSI_LeftBracket, "BracketLeft"), (kVK_ANSI_RightBracket, "BracketRight"),
        (kVK_ANSI_Backslash, "Backslash"),
        (kVK_CapsLock, "CapsLock"), (kVK_ANSI_A, "KeyA"), (kVK_ANSI_S, "KeyS"),
        (kVK_ANSI_D, "KeyD"), (kVK_ANSI_F, "KeyF"), (kVK_ANSI_G, "KeyG"), (kVK_ANSI_H, "KeyH"),
        (kVK_ANSI_J, "KeyJ"), (kVK_ANSI_K, "KeyK"), (kVK_ANSI_L, "KeyL"),
        (kVK_ANSI_Semicolon, "Semicolon"), (kVK_ANSI_Quote, "Quote"), (kVK_Return, "Enter"),
        (kVK_Shift, "ShiftLeft"), (kVK_ANSI_Z, "KeyZ"), (kVK_ANSI_X, "KeyX"),
        (kVK_ANSI_C, "KeyC"), (kVK_ANSI_V, "KeyV"), (kVK_ANSI_B, "KeyB"), (kVK_ANSI_N, "KeyN"),
        (kVK_ANSI_M, "KeyM"), (kVK_ANSI_Comma, "Comma"), (kVK_ANSI_Period, "Period"),
        (kVK_ANSI_Slash, "Slash"), (kVK_RightShift, "ShiftRight"), (kVK_UpArrow, "ArrowUp"),
        (kVK_Control, "ControlLeft"), (kVK_Command, "MetaLeft"), (kVK_Option, "AltLeft"),
        (kVK_Space, "Space"), (kVK_RightOption, "AltRight"), (kVK_RightControl, "ControlRight"),
        (kVK_LeftArrow, "ArrowLeft"), (kVK_DownArrow, "ArrowDown"), (kVK_RightArrow, "ArrowRight"),
    ]

    // Keep no key identifiers. A pulse may wake an idle-hidden puppet;
    // sample the switches once the renderer confirms visibility.
    private var resample = false
    private var authorized: Bool?

    mutating func sample(
        pulse: Bool, exact: Bool, visible: Bool, blocked: Bool,
        permitted: () -> Bool, isDown: (CGKeyCode) -> Bool
    ) -> Any {
        guard !blocked, exact else {
            resample = false
            authorized = nil
            if blocked { return NSNull() }
            return pulse
        }
        guard visible else {
            resample = pulse
            return pulse
        }
        // Check permission again before every read, including a held chord.
        // No TCC or physical-switch polling is needed during idle frames.
        if authorized == nil || pulse || resample { authorized = permitted() }
        guard authorized == true else {
            resample = false
            return pulse
        }
        guard pulse || resample else { return [String]() }
        let down = Self.switches.compactMap { code, name -> String? in
            if isDown(CGKeyCode(code))
                || (code == kVK_Command && isDown(CGKeyCode(kVK_RightCommand)))
                || (code == kVK_Return && isDown(CGKeyCode(kVK_ANSI_KeypadEnter)))
            { return name }
            return nil
        }
        let wasHeld = resample
        resample = !down.isEmpty
        // A tap can end between samples. A known release is not another tap.
        if pulse && !wasHeld && down.isEmpty { return true }
        return down
    }
}

@MainActor
private final class Signals {
    private var previousKeys: UInt32?
    private var previousModifiers: UInt32?
    private var lastPresentationCheck = -Double.infinity
    private var fullscreen = false
    private var backgroundPad = false
    private var lastControllerScan = -Double.infinity
    private weak var pad: GCExtendedGamepad?

    // Modifiers produce flagsChanged rather than keyDown. They only wake
    // the physical keyboard, never the default anonymous typing animation.
    func keyPulse(enabled: Bool, modifiers: Bool = false) -> Bool {
        guard enabled else {
            previousKeys = nil
            previousModifiers = nil
            return false
        }
        let value = CGEventSource.counterForEventType(.combinedSessionState, eventType: .keyDown)
        let flags = modifiers
            ? CGEventSource.counterForEventType(.combinedSessionState, eventType: .flagsChanged) : nil
        defer {
            previousKeys = value
            previousModifiers = flags
        }
        return (previousKeys.map { $0 != value } ?? false)
            || (previousModifiers != nil && flags != nil && flags != previousModifiers)
    }

    func isFullscreen(enabled: Bool, now: Double) -> Bool {
        guard enabled else {
            lastPresentationCheck = -Double.infinity
            return false
        }
        if now - lastPresentationCheck >= 0.2 {
            // AppKit reports the active application's system-wide presentation
            // options. A borderless window alone is not proof of full screen.
            let options = NSApp.currentSystemPresentationOptions
            fullscreen = options.contains(.fullScreen) || options.contains([.hideDock, .hideMenuBar])
            lastPresentationCheck = now
        }
        return fullscreen
    }

    func useGamepad(_ enabled: Bool) {
        guard enabled != backgroundPad else { return }
        backgroundPad = enabled
        GCController.shouldMonitorBackgroundEvents = enabled
        pad = nil
        lastControllerScan = -Double.infinity
    }

    func controller(now: Double) -> [Float]? {
        guard backgroundPad else { return nil }
        if let active = GCController.current?.extendedGamepad {
            pad = active
        } else if now - lastControllerScan >= 0.45 {
            pad = GCController.controllers().compactMap(\.extendedGamepad).first
            lastControllerScan = now
        }
        guard let p = pad else { return nil }
        // Standard Gamepad order. Apple sticks have positive Y pointing up.
        return [
            p.leftThumbstick.xAxis.value, -p.leftThumbstick.yAxis.value,
            p.rightThumbstick.xAxis.value, -p.rightThumbstick.yAxis.value,
            p.buttonA.value, p.buttonB.value, p.buttonX.value, p.buttonY.value,
            p.leftShoulder.value, p.rightShoulder.value, p.leftTrigger.value, p.rightTrigger.value,
            p.buttonOptions?.value ?? 0, p.buttonMenu.value,
            p.leftThumbstickButton?.value ?? 0, p.rightThumbstickButton?.value ?? 0,
            p.dpad.up.value, p.dpad.down.value, p.dpad.left.value, p.dpad.right.value,
            p.buttonHome?.value ?? 0,
        ]
    }
}

@MainActor
final class FuwaApp: NSObject, NSApplicationDelegate, WKNavigationDelegate, NSMenuDelegate, NSWindowDelegate,
    WKScriptMessageHandler
{
    private let testing = CommandLine.arguments.contains("--self-test")
    private let background = CommandLine.arguments.contains("--background")
    private var panel: PuppetPanel!
    private var view: WKWebView!
    private var window: NSWindow?
    private var main: WKWebView?
    private var editor: PlacementWindow?
    private var uiReady = false
    private var settings = Preferences()
    private var changes: [SettingsChange] = []
    private var applying = false
    private var fileError = false
    private var testReport = ""
    private var uiChecked = false
    private var testTarget: Placement = .pet
    private let signals = Signals()
    private var lastPad: [Float]?
    private var padPending = false
    private var padSent = false
    private var status: NSStatusItem?
    private var displayLink: CADisplayLink?
    private var pacer = FramePacer()
    private var maximumFPS = 60
    private var inputMonitor: Any?
    private var scrollAmount: CGFloat = 0
    private var currentDisplay: NSScreen?
    private var parkedDisplay: NSScreen?
    private var deviceShowing = false
    private var displayBounds = NSRect.zero
    private var keyboardPulse = false
    private var keycaps = Keycaps()
    private var keycapsVisible = false
    private var keyboardInUse = false
    private var advertisedPermission: Bool?
    private let drawScript = "return [...drawSample(...sample), desktopKeycapsVisible()];"
    private var buttonPulses = 0
    private var currentPad: [Float]?
    private var reset = true
    private var paused = false
    private var characters = [[String]]()
    private var character = ""
    private var menuOpen = false
    private var lastProbe = 0.0
    private var probing = false
    private var hint = 0
    private let roleQueue = DispatchQueue(label: "fuwa.role", qos: .utility)
    private var size = 92
    private var previousMouse = NSPoint.zero
    private var previousButtons = 0
    private var sampleTime = 0.0

    private let systemLanguage = Locale.preferredLanguages.first ?? "en"
    private var usesChinese: Bool {
        let language = settings["language"] as? String ?? "auto"
        return (language == "auto" ? systemLanguage : language).lowercased().hasPrefix("zh")
    }
    private func localized(_ zh: String, _ en: String) -> String { usesChinese ? zh : en }
    private var quitTitle: String { localized("退出 " + appName, "Quit " + appName) }

    private func makeWebView(_ page: String, in window: NSWindow, withBridge: Bool) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        if withBridge { config.userContentController.add(self, name: "fuwa") }
        let browser = WKWebView(frame: window.contentLayoutRect, configuration: config)
        browser.navigationDelegate = self
        window.contentView = browser
        if let url = Bundle.main.url(forResource: page, withExtension: "html") {
            browser.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
        } else {
            fail(localized("缺少内置页面 \(page).html。", "The bundled page \(page).html is missing."))
        }
        return browser
    }

    func applicationDidFinishLaunching(_ note: Notification) {
        // Honor the saved language even if loading the bundled page fails.
        // The shared JS still normalizes every setting before the first frame.
        if !testing {
            do {
                settings = try SettingsFile.load() ?? [:]
            } catch {
                fileError = true
            }
        }
        let bounds = NSRect(origin: .zero, size: PuppetPanel.compactSize)
        panel = PuppetPanel(
            contentRect: bounds, styleMask: [.borderless, .nonactivatingPanel],
            backing: .buffered, defer: false)
        panel.isOpaque = false
        panel.hasShadow = false
        panel.backgroundColor = .clear
        panel.level = .floating
        panel.ignoresMouseEvents = true
        panel.hidesOnDeactivate = false
        panel.isReleasedWhenClosed = false
        panel.collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary, .ignoresCycle, .stationary]
        view = makeWebView("overlay", in: panel, withBridge: false)
        view.setValue(false, forKey: "drawsBackground")
        view.underPageBackgroundColor = .clear
        if testing {
            DispatchQueue.main.asyncAfter(deadline: .now() + 45) { self.fail("WebKit test timed out.") }
        }
    }

    @objc private func showMain() {
        if editor != nil { finishPlacement(.cancel) }
        if window == nil {
            let available = NSScreen.main?.visibleFrame.size ?? NSSize(width: 1100, height: 820)
            let rect = NSRect(
                x: 0, y: 0, width: min(1100, available.width),
                height: min(760, max(530, available.height - 48)))
            let host = NSWindow(
                contentRect: rect, styleMask: [.titled, .closable, .miniaturizable, .resizable],
                backing: .buffered, defer: false)
            host.title = appName
            host.contentMinSize = NSSize(width: 720, height: 530)
            host.tabbingMode = .disallowed
            host.isReleasedWhenClosed = false
            host.delegate = self
            host.center()
            window = host
            main = makeWebView("index", in: host, withBridge: true)
        }
        if !testing {
            installAppMenu()
            if window?.isMiniaturized == true { window?.deminiaturize(nil) }
            window?.makeKeyAndOrderFront(nil)
            NSApp.activate()
        }
    }
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows: Bool) -> Bool {
        if !testing, status != nil { showMain() }
        return true
    }

    func applicationDidBecomeActive(_ notification: Notification) {
        guard !testing, editor == nil, window?.isVisible == true else { return }
        clearKeyboard()
        guard uiReady, !applying else { return }
        // System Settings may have changed while the editor was in the background.
        if advertisedPermission != CGPreflightListenEventAccess() { sendToMain() }
    }

    func applicationDidResignActive(_ notification: Notification) {
        if editor != nil { finishPlacement(.cancel) }
    }

    func windowDidResignKey(_ notification: Notification) {
        if let editor, notification.object as? NSWindow === editor { finishPlacement(.cancel) }
    }

    func windowWillClose(_ notification: Notification) {
        guard let editor, let closed = notification.object as? NSWindow else { return }
        if closed === editor || closed === window { finishPlacement(.cancel) }
    }

    private func beginPlacement(_ target: Placement) {
        guard editor == nil else { return }
        let screens = NSScreen.screens
        let display = testing
            ? (target == .pet ? screens.first : screens.last)
            : PuppetPanel.display(at: NSEvent.mouseLocation, in: screens)
        guard let display = display ?? screens.first,
            Bundle.main.url(forResource: "overlay", withExtension: "html") != nil
        else { return sendToMain(editResult: .error) }
        let restore = window?.isVisible == true && window?.isMiniaturized == false
        let host = PlacementWindow(target: target, on: display, restoreMain: restore)
        editor = host
        if !testing {
            previewPad(nil)
            stop()
            menu()
        }
        host.delegate = self
        let browser = makeWebView("overlay", in: host, withBridge: true)
        browser.setValue(false, forKey: "drawsBackground")
        browser.underPageBackgroundColor = .clear
        // Do not expose an empty window if initialization never finishes.
        DispatchQueue.main.asyncAfter(deadline: .now() + 12) { [weak self, weak host] in
            guard let self, let host, host === self.editor, !host.ready else { return }
            self.finishPlacement(.error)
        }
    }

    private func preparePlacement(_ host: PlacementWindow, browser: WKWebView) {
        guard !host.ready, trusted(browser.url, page: "overlay") else { return finishPlacement(.error) }
        let args: Preferences = [
            "input": settings, "target": host.target.rawValue, "lang": usesChinese ? "zh-CN" : "en",
        ]
        browser.callAsyncJavaScript(
            "return desktopEditStart(input, target, lang);",
            arguments: args, in: nil, in: .page
        ) { [weak self, weak host, weak browser] response in
            guard let self, let host, host === self.editor, let browser, browser === host.browser else { return }
            if self.testing, case .failure(let error) = response { return self.fail(error) }
            guard case .success(let started) = response, started as? Bool == true else {
                return self.finishPlacement(.error)
            }
            host.ready = true
            if self.testing { return self.simulatePlacement(host, browser: browser) }
            if host.restoreMain { self.window?.orderOut(nil) }
            host.ignoresMouseEvents = false
            NSApp.activate()
            host.makeKeyAndOrderFront(nil)
            host.makeFirstResponder(browser)
            DispatchQueue.main.asyncAfter(deadline: .now() + 0.5) { [weak self, weak host] in
                guard let self, let host, host === self.editor, !host.isKeyWindow else { return }
                self.finishPlacement(.cancel)
            }
        }
    }

    private func discardPlacement() {
        guard let host = editor else { return }
        editor = nil
        host.ignoresMouseEvents = true
        host.delegate = nil
        host.orderOut(nil)
        if let browser = host.browser {
            browser.navigationDelegate = nil
            browser.configuration.userContentController.removeScriptMessageHandler(forName: "fuwa")
            browser.stopLoading()
            host.contentView = nil
        }
    }

    private func finishPlacement(_ result: EditResult, patch: Preferences? = nil) {
        guard let host = editor else { return }
        let returnFocus = NSApp.isActive && host.isKeyWindow
        discardPlacement()
        if host.ready && host.restoreMain && !testing {
            // Never steal focus back after the user switches applications.
            if returnFocus { window?.makeKeyAndOrderFront(nil) }
            else { window?.orderFront(nil) }
        }
        if let patch {
            apply(.placed(patch, host.target == .pet ? host.display : nil))
        } else {
            if !testing {
                menu()
                if !paused { start() }
            }
            sendToMain(editResult: result)
        }
    }

    // The only prompting path is the visible settings page's explicit button.
    private func inputMonitoring() {
        guard !testing, NSApp.isActive, window?.isKeyWindow == true, let main else { return }
        main.evaluateJavaScript("navigator.userActivation.isActive") { [weak self, weak main] active, _ in
            guard let self, let main, main === self.main, self.trusted(main.url, page: "index"),
                active as? Bool == true, self.editor == nil, NSApp.isActive, self.window?.isKeyWindow == true
            else { return }
            if !CGPreflightListenEventAccess(), !CGRequestListenEventAccess(),
                let url = URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_ListenEvent")
            { NSWorkspace.shared.open(url) }
            self.sendToMain()
        }
    }

    private func installAppMenu() {
        let bar = NSMenu()
        let app = NSMenu(title: appName)
        app.addItem(
            withTitle: localized("关闭窗口", "Close Window"), action: #selector(NSWindow.performClose(_:)),
            keyEquivalent: "w")
        app.addItem(
            withTitle: quitTitle, action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        bar.addItem(NSMenuItem())
        bar.items[0].submenu = app
        NSApp.mainMenu = bar
    }

    private func trusted(_ url: URL?, page: String) -> Bool {
        guard let url, url.isFileURL,
            let expected = Bundle.main.url(forResource: page, withExtension: "html")
        else { return false }
        return url.standardizedFileURL == expected.standardizedFileURL
    }
    func webView(
        _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
        decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
    ) {
        let page = webView === main ? "index" : "overlay"
        let allow = action.targetFrame?.isMainFrame == true && trusted(action.request.url, page: page)
        decisionHandler(allow ? .allow : .cancel)
    }
    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let source = message.webView, message.frameInfo.isMainFrame,
            let text = message.body as? String, text.utf8.count <= 65536,
            let command = try? JSONSerialization.jsonObject(with: Data(text.utf8)) as? Preferences,
            let type = command["type"] as? String
        else { return }
        if let editor {
            guard editor.ready, source === editor.browser,
                trusted(message.frameInfo.request.url, page: "overlay"), trusted(source.url, page: "overlay")
            else { return }
            if type == "cancel" { finishPlacement(.cancel) }
            if type == "placed" {
                guard let patch = editor.target.patch(command) else { return finishPlacement(.error) }
                finishPlacement(.saved, patch: patch)
            }
            return
        }
        guard source === main, trusted(message.frameInfo.request.url, page: "index"),
            trusted(source.url, page: "index") else { return }
        if type == "ready" {
            uiReady = true
            sendToMain()
        } else if uiReady {
            switch type {
            case "save":
                if let input = command["settings"] as? Preferences { apply(.save(input)) }
            case "inputMonitoring": inputMonitoring()
            case "togglePause":
                if !testing, editor == nil { toggle() }
            case "edit":
                guard let id = command["target"] as? String, let target = Placement(rawValue: id)
                else { return sendToMain(editResult: .error) }
                guard testing || window?.isKeyWindow == true else { return sendToMain(editResult: .cancel) }
                apply(.edit(target))
            default: break
            }
        }
    }

    private func fail(_ error: Error) {
        let issue = error as NSError
        if testing {
            return fail(issue.userInfo["WKJavaScriptExceptionMessage"] as? String ?? error.localizedDescription)
        }
        // The OS may use another locale. Keep its code for troubleshooting.
        let reason =
            issue.domain == NSURLErrorDomain
            ? localized("无法载入内置页面。请重新打开应用。", "The built-in page failed to load. Reopen the app.")
            : localized("无法与内置页面通信。请重新打开应用。", "The built-in page is not responding. Reopen the app.")
        fail("\(reason) (\(issue.domain) \(issue.code))")
    }

    private func fail(_ reason: String) {
        if testing {
            fputs(reason + "\n", stderr)
            exit(1)
        }
        discardPlacement()
        stop()
        let alert = NSAlert()
        alert.messageText = localized("\(appName) 无法显示人偶", "\(appName) can’t display the character")
        alert.informativeText = reason
        alert.addButton(withTitle: localized("退出", "Quit"))
        alert.runModal()
        NSApp.terminate(nil)
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if webView === editor?.browser { return finishPlacement(.error) }
        guard webView === view || webView === main else { return }
        fail(error)
    }
    func webView(
        _ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error
    ) {
        self.webView(webView, didFail: navigation, withError: error)
    }
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if webView === editor?.browser { return finishPlacement(.error) }
        guard webView === view || webView === main else { return }
        fail(localized("WebKit 已停止运行。请重新打开应用。", "WebKit stopped responding. Reopen the app."))
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        if let editor, webView === editor.browser { return preparePlacement(editor, browser: webView) }
        guard webView === view else { return }
        Task {
            do {
                guard
                    let rows = try await view.evaluateJavaScript("Fuwa.plush.init() ? desktopChoices() : null")
                        as? [[String]],
                    !rows.isEmpty, rows.allSatisfy({ $0.count == 3 && !$0.contains("") })
                else {
                    return fail(
                        localized(
                            "需要 WebGL 2 和有效的角色列表。",
                            "WebGL 2 and a valid character list are required."))
                }
                characters = rows
                if testing {
                    guard panel.ignoresMouseEvents, !panel.isVisible, !panel.isOpaque else {
                        return fail("Overlay window invariant failed")
                    }
                    guard checkPacing() else { return fail("Display pacing failed") }
                    guard let report = try await view.evaluateJavaScript("checkRenderer()") as? String,
                        report.hasPrefix("3D ready")
                    else { return fail("Renderer self-test failed") }
                    guard checkTrainViewport() else { return fail("Train viewport failed") }
                    guard try await checkTopEdge() else { return fail("Top edge projection failed") }
                    testReport =
                        report + " / frame pacing OK / train viewport OK / top edge OK (\(NSScreen.screens.count) displays)"
                }
                apply(.boot)
            } catch { fail(error) }
        }
    }

    // Synthetic timestamps exercise adaptive and fractional rates without
    // scheduling a real input callback or making the overlay visible.
    private func checkPacing() -> Bool {
        for display in [60, 90, 120, 144, 165, 240] {
            for requested in [0, 30, 60, 90, 120, 144, 165, 240] {
                var clock = FramePacer()
                let rate = FramePacer.limit(requested, display: display)
                guard rate == min(display, requested == 0 ? 120 : requested) else { return false }
                var count = 0
                for tick in 0..<(2 * display) {
                    let jitter = tick.isMultiple(of: 2) ? 0.00048 : -0.00048
                    if clock.request(at: 1 + Double(tick) / Double(display) + jitter, rate: rate) {
                        count += 1
                        if clock.finish() { return false }
                    }
                }
                guard abs(count - 2 * rate) <= 1 else { return false }
            }
        }
        var clock = FramePacer()
        clock.activate(at: 1)
        guard clock.target(at: 2.49, limit: 144, train: true) == 144,
            clock.target(at: 3, limit: 144, train: true) == 60,
            clock.target(at: 4, limit: 144, train: false) == 30,
            clock.target(at: 4, limit: 144, train: true) == 15
        else { return false }
        clock.rendered("sleep", at: 4)
        guard clock.target(at: 4.5, limit: 60, train: false) == 10 else { return false }
        clock.rendered("type", at: 4.6)
        guard clock.target(at: 4.7, limit: 120, train: false) == 30 else { return false }
        clock.rendered("roll", at: 5)
        guard clock.target(at: 6.49, limit: 120, train: true) == 120,
            clock.request(at: 7, rate: 120)
        else { return false }
        // Twelve ticks during one expensive draw leave a single fresh frame.
        for i in 1...12 where clock.request(at: 7 + Double(i) / 120, rate: 120) {
            return false
        }
        guard clock.finish(), !clock.finish(), clock.request(at: 8, rate: 120),
            !clock.request(at: 8.1, rate: 120)
        else { return false }
        clock.discard()
        guard !clock.finish() else { return false }
        clock.rendered("sixseven", at: 8.2)
        guard clock.target(at: 9.69, limit: 120, train: true) == 120 else { return false }
        for screen in NSScreen.screens {
            let link = screen.displayLink(target: self, selector: #selector(frame(_:)))
            link.isPaused = true
            link.invalidate()
        }
        return true
    }

    // AppKit commits the new surface before WebKit reports its new
    // innerWidth/innerHeight. Pass the requested size in logical points so
    // the first compact frame after a train never uses the old display size.
    private func drawArguments(
        time: Double, x: CGFloat, y: CGFloat, display: NSSize, character: String, size: Int,
        buttons: Int = 0, wheel: CGFloat = 0, reduced: Bool = false, reset: Bool = true,
        avoid: Int = 0, keys: Any = false, fullscreen: Bool = false, pad: [Float]? = nil
    ) -> [String: Any] {
        let sample: [Any] = [
            time, x, y, display.width, display.height, buttons, wheel, character, size,
            reduced, reset, avoid, keys, fullscreen, pad as Any? ?? NSNull(),
            panel.frame.width, panel.frame.height,
        ]
        return ["sample": sample]
    }

    private func checkTrainViewport() -> Bool {
        let displays = NSScreen.screens
        let original = panel.frame
        defer { panel.setFrame(original, display: false) }
        // Enter, cross all available displays, then exit via each mode that
        // must restore the compact overlay before the top-edge regression.
        for disabled in [["train": false], ["follow": false], ["game": true]] {
            var request: Preferences = ["train": true, "follow": true, "game": false]
            for screen in displays {
                panel.prepareViewport(for: trainMode(request) ? screen.frame : nil)
                guard panel.frame == screen.frame, view.bounds.size == screen.frame.size,
                    !panel.isVisible, panel.ignoresMouseEvents, !panel.canBecomeKey, !panel.canBecomeMain
                else { return false }
            }
            request.merge(disabled) { _, value in value }
            panel.prepareViewport(for: trainMode(request) ? displays.first?.frame : nil)
            guard panel.frame.size == PuppetPanel.compactSize, view.bounds.size == panel.frame.size
            else { return false }
        }
        return !displays.isEmpty
    }

    // Exercise both the WebKit projection and AppKit's constraint hook.
    // setFrameOrigin alone may bypass the latter on an unordered panel.
    private func checkTopEdge() async throws -> Bool {
        let displays = NSScreen.screens
        let initial = panel.frame.origin
        defer { panel.setFrameOrigin(initial) }
        for screen in displays {
            let r = screen.frame
            let mouse = NSPoint(x: r.midX, y: r.maxY)
            guard PuppetPanel.display(at: mouse, in: displays) === screen else { return false }
            let args = drawArguments(
                time: 1, x: r.width / 2, y: 0, display: r.size,
                character: characters[0][0], size: 92)
            let result = try await view.callAsyncJavaScript(
                "return drawSample(...sample);", arguments: args, in: nil, contentWorld: .page)
            guard let values = result as? [Any], values.count == 3,
                let left = values[1] as? NSNumber, let top = values[2] as? NSNumber,
                top.doubleValue < 0
            else { return false }
            panel.place(left: left.doubleValue, top: top.doubleValue, on: r)
            let placed = panel.frame
            guard !panel.isVisible, panel.ignoresMouseEvents,
                panel.constrainFrameRect(placed, to: screen) == placed,
                abs(placed.minX - r.minX - left.doubleValue) < 1,
                abs(r.maxY - placed.maxY - top.doubleValue) < 1,
                (0...92).contains(r.maxY - placed.midY)
            else { return false }
        }
        return !displays.isEmpty
    }

    // Serialize UI writes and status menu patches. A patch is applied to the
    // most recent full object, even when a slider write is still in flight.
    private func apply(_ change: SettingsChange) {
        if case .save = change, case .save? = changes.last { changes.removeLast() }
        changes.append(change)
        guard !applying else { return }
        applying = true
        pacer.discard()
        Task {
            defer { applying = false }
            while !changes.isEmpty {
                let next = changes.removeFirst()
                var raw: Any = NSNull()
                var patch: Preferences = [:]
                switch next {
                case .boot:
                    if !settings.isEmpty { raw = settings }
                case .save(let input): raw = input
                case .edit(let target):
                    beginPlacement(target)
                    continue
                case .patch(let input), .placed(let input, _):
                    raw = settings
                    patch = input
                }
                do {
                    let normalized = try await view.callAsyncJavaScript(
                        "return desktopConfigure(input, patch);", arguments: ["input": raw, "patch": patch],
                        in: nil, contentWorld: .page)
                    guard let options = normalized as? Preferences,
                        let id = options["character"] as? String, characters.contains(where: { $0[0] == id }),
                        let points = options["size"] as? Int, (44...240).contains(points)
                    else { return fail(localized("设置格式无效。", "The settings are invalid.")) }
                    if id != character || points != size || trainMode(options) != trainMode(settings)
                        || (options["follow"] as? Bool) != (settings["follow"] as? Bool)
                    {
                        reset = true
                    }
                    if case .placed(_, let display?) = next {
                        parkedDisplay = display
                    } else if options["follow"] as? Bool != settings["follow"] as? Bool {
                        parkedDisplay = options["follow"] as? Bool == false ? currentDisplay : nil
                    }
                    if ["typing", "keycaps", "game"].contains(where: {
                        options[$0] as? Bool != settings[$0] as? Bool
                    }) || options["device"] as? String != settings["device"] as? String {
                        clearKeyboard()
                        deviceShowing = false
                    }
                    if !trainMode(options) { panel.prepareViewport(for: nil) }
                    let previousLanguage = usesChinese
                    settings = options
                    size = points
                    character = id
                    if case .boot = next {
                        if !testing { addStatusItem() }
                        if testing || !background { showMain() }
                        continue
                    }
                    if !testing {
                        pacer.activate(at: CACurrentMediaTime())
                        do {
                            try SettingsFile.save(options)
                            fileError = false
                        } catch { fileError = true }
                        if case .placed = next {
                            if !paused { start() }
                        } else { signals.useGamepad(!paused && wantsPad) }
                        if previousLanguage != usesChinese, window != nil { installAppMenu() }
                        menu()
                    }
                    if case .patch = next { sendToMain() }
                    if case .placed = next { sendToMain(editResult: fileError ? .error : .saved) }
                    if let main, uiReady {
                        _ = try await main.callAsyncJavaScript(
                            "window.fuwaDesktopStatus(ok);",
                            arguments: ["ok": !fileError], in: nil, contentWorld: .page)
                    }
                    if testing { try await verifyBridge(next) }
                } catch { return fail(error) }
            }
        }
    }
    private func trainMode(_ options: Preferences) -> Bool {
        options["train"] as? Bool == true && options["follow"] as? Bool == true
            && options["game"] as? Bool == false
    }
    private func enabled(_ flag: String) -> Bool { settings[flag] as? Bool == true }
    private var keyboardPreview: Bool { enabled("game") && settings["device"] as? String == "keyboard" }
    private var wantsKeyboard: Bool { enabled("typing") && (!enabled("game") || keyboardPreview) }
    private var editorFront: Bool { NSApp.isActive && window?.isVisible == true && window?.isMiniaturized == false }
    private var wantsPad: Bool { enabled("game") ? !keyboardPreview : enabled("detectPad") }

    private func clearKeyboard() {
        keyboardPulse = false
        keycapsVisible = false
        keycaps = Keycaps()
        _ = signals.keyPulse(enabled: false)
        if keyboardInUse {
            keyboardInUse = false
            view.evaluateJavaScript("desktopClearKeycaps()")
        }
    }

    private func keyboardInput(fullscreen: Bool, avoid: Int) -> Any {
        guard !testing, wantsKeyboard else { return false }
        let blocked = paused || applying || editorFront || menuOpen || fullscreen
            || avoid == 2 || (avoid == 1 && settings["avoid"] as? String == "hide")
            || (!enabled("game") && (previousButtons != 0 || buttonPulses != 0 || scrollAmount != 0))
            || IsSecureEventInputEnabled()
        // Sample only when actually sending a frame. The pending redraw slot
        // holds no key identifiers. No input-monitoring request is made.
        let keys = keycaps.sample(
            pulse: keyboardPulse, exact: enabled("keycaps"),
            visible: keycapsVisible && panel.isVisible && !reset, blocked: blocked,
            permitted: { CGPreflightListenEventAccess() },
            isDown: { CGEventSource.keyState(.combinedSessionState, key: $0) })
        if blocked {
            keyboardInUse = false
        } else if keyboardPulse || (keys as? [String])?.isEmpty == false {
            keyboardInUse = true
        }
        return keys
    }

    private func sendToMain(editResult: EditResult? = nil) {
        guard let main, uiReady, !settings.isEmpty else { return }
        // A background panel cannot guarantee balanced cursor hide/show
        // across other foreground apps. Keep the system pointer intact.
        var caps: Preferences = [
            "platform": "macos", "locale": systemLanguage, "typing": true, "keycaps": true,
            "fullscreen": true, "gamepad": true, "hideArrow": false,
            "inputMonitoring": true, "desktopEdit": true,
            "desktopPause": true, "paused": paused,
        ]
        advertisedPermission = !testing && CGPreflightListenEventAccess()
        if advertisedPermission == false { caps["keycapsPermission"] = "needed" }
        let args: Preferences = [
            "input": settings, "caps": caps, "failed": fileError, "ended": editResult?.rawValue ?? "",
        ]
        main.callAsyncJavaScript(
            """
            window.fuwaDesktopLoad(input, caps);
            if (failed) window.fuwaDesktopStatus(false);
            if (ended) window.fuwaDesktopEditEnded(ended);
            """,
            arguments: args, in: nil, in: .page
        ) { [weak self] result in
            guard let self else { return }
            if case .failure(let error) = result { return self.fail(error) }
            if self.testing && !self.uiChecked { self.startBridgeTest() }
            if self.testing, let editResult { self.verifyPlacement(editResult) }
        }
    }

    // Use the actual two WebViews and the bound message handler in self-test,
    // but never show a window, touch user settings or register for input.
    private func checkKeycaps() async throws -> Bool {
        let layout = try await view.evaluateJavaScript("Fuwa.keyboard.keys.map(k => k.code)") as? [String]
        guard layout == Keycaps.switches.map({ $0.1 }),
            Set(Keycaps.switches.map { $0.0 }).count == Keycaps.switches.count
        else { return false }

        var caps = Keycaps()
        var reads = 0
        func synthetic(
            _ down: [Int] = [], pulse: Bool = true, exact: Bool = true,
            visible: Bool = true, blocked: Bool = false, allowed: Bool = true
        ) -> Any {
            caps.sample(
                pulse: pulse, exact: exact, visible: visible, blocked: blocked, permitted: { allowed },
                isDown: { code in
                    reads += 1
                    return down.contains(Int(code))
                })
        }
        guard synthetic(pulse: false) as? [String] == [],
            synthetic(exact: false) as? Bool == true, synthetic(allowed: false) as? Bool == true,
            synthetic(blocked: true) is NSNull, synthetic(visible: false) as? Bool == true, reads == 0
        else { return false }
        let chord = synthetic([kVK_ANSI_A, kVK_ANSI_P, kVK_RightShift, kVK_F3], pulse: false)
        let held = synthetic([kVK_RightShift], pulse: false)
        let released = synthetic(pulse: true)
        guard chord as? [String] == ["KeyP", "KeyA", "ShiftRight"], held as? [String] == ["ShiftRight"],
            released as? [String] == [], synthetic(pulse: true) as? Bool == true,
            synthetic(blocked: true) is NSNull,
            synthetic([kVK_RightCommand, kVK_ANSI_KeypadEnter]) as? [String] == ["Enter", "MetaLeft"],
            synthetic([kVK_RightCommand, kVK_Command, kVK_Return, kVK_ANSI_KeypadEnter]) as? [String]
                == ["Enter", "MetaLeft"],
            synthetic(pulse: false) as? [String] == []
        else { return false }
        _ = try await view.callAsyncJavaScript(
            "desktopConfigure(input, {game:true,device:'keyboard',typing:true,keycaps:true});",
            arguments: ["input": settings], in: nil, contentWorld: .page)
        for (i, input) in [true as Any, chord, held, released, chord, NSNull()].enumerated() {
            let args = drawArguments(
                time: 11 + 0.04 * Double(i), x: 520, y: 355, display: NSSize(width: 1080, height: 720),
                character: character, size: size, reset: i == 0, keys: input)
            let reply = try await view.callAsyncJavaScript(drawScript, arguments: args, in: nil, contentWorld: .page)
            let count = try await view.evaluateJavaScript("keyboard.held.size") as? Int
            guard let frame = reply as? [Any], frame.count == 4, frame[0] as? String == "type",
                frame[3] as? Bool == true, count == ((input as? [String])?.count ?? 0)
            else { return false }
        }
        let cleared = try await view.callAsyncJavaScript(
            "desktopClearKeycaps(); desktopConfigure(input); return !desktopKeycapsVisible() && !keyboard.held.size;",
            arguments: ["input": settings], in: nil, contentWorld: .page)
        return cleared as? Bool == true
    }

    private func menuHasNames(column: Int) -> Bool {
        let menu = makeStatusMenu()
        let groups = menu.items.compactMap { item in item.submenu.map { (item.title, $0.items) } }
        guard groups.count == 3, let name = selectedName else { return false }
        let (roleTitle, roles) = groups[0], (sizeTitle, sizes) = groups[1], (languageTitle, languages) = groups[2]
        let zh = column == 1
        return roleTitle == (zh ? "角色 · \(name)" : "Character · \(name)")
            && sizeTitle == (zh ? "人偶大小 · \(size) px" : "Size · \(size) px")
            && languageTitle == (zh ? "语言" : "Language")
            && roles.map(\.title) == characters.map { $0[column] }
            && roles.filter { $0.state == .on }.map { $0.representedObject as? String } == [character]
            && sizes.filter { $0.state == .on }.map(\.tag) == [size]
            && languages.count == 3
            && languages.filter { $0.state == .on }.map { $0.representedObject as? String } == [settings["language"] as? String]
            && menu.items.contains(where: { $0.action == #selector(disableKeycaps) }) == enabled("keycaps")
    }

    private func startBridgeTest() {
        guard let main, window?.isVisible == false, !panel.isVisible else { return fail("UI must stay hidden") }
        guard settings["language"] as? String == "auto", wantsPad, !keyboardPreview,
            !enabled("typing"), !enabled("keycaps"),
            menuHasNames(column: systemLanguage.lowercased().hasPrefix("zh") ? 1 : 2)
        else { return fail("Automatic menu language failed") }
        uiChecked = true
        Task {
            do {
                guard let check = try await main.evaluateJavaScript("window.fuwaDesktopCheck()") as? String,
                    check.hasPrefix("Fuwa UI ready")
                else { return fail("Main interface check failed") }
                testReport += " / \(check)"
                _ = try await main.callAsyncJavaScript(
                    """
                    const world = document.getElementById("world");
                    const press = (digit, key) => !world.dispatchEvent(new KeyboardEvent("keydown", {
                      code: "Digit" + digit, key, bubbles: true, cancelable: true
                    }));
                    // Exercise the stage's visible input path without showing the test window.
                    Object.defineProperty(document, "hidden", { value: false, configurable: true });
                    for (const digit of "676767") press(digit, digit);
                    const sixseven = document.querySelectorAll("#strip button")[Object.keys(Fuwa.clips).indexOf("sixseven")];
                    const active = () => sixseven.getAttribute("aria-pressed") === "true";
                    const kept = active() && press("6", "-") && press("7", "è") && active();
                    delete document.hidden;
                    if (!kept) throw Error("Physical 67 was interrupted");
                    window.webkit.messageHandlers.fuwa.postMessage(JSON.stringify({
                      type: 'save', settings: {...input, size:128, fps:144, game:true, typing:true, keycaps:true, language:"en"}
                    }));
                    """, arguments: ["input": settings], in: nil, contentWorld: .page)
            } catch { fail(error) }
        }
    }
    private func verifyBridge(_ next: SettingsChange) async throws {
        switch next {
        case .boot, .edit, .placed: break
        case .save:
            guard size == 128, settings["fps"] as? Int == 144, enabled("game"), enabled("typing")
            else { return fail("UI save lost data") }
            guard settings["language"] as? String == "en", enabled("keycaps"), menuHasNames(column: 2)
            else { return fail("English menu failed") }
            disableKeycaps()
        case .patch(let changes):
            if changes["keycaps"] as? Bool == false {
                guard !enabled("keycaps"), enabled("typing"), enabled("game"), menuHasNames(column: 2)
                else { return fail("The privacy shortcut changed unrelated settings") }
                apply(.patch([
                    "size": 92, "language": "zh-CN", "character": characters[characters.count - 1][0],
                    "keyboardPlacement": ["fixed": true, "x": 1, "y": 1] as Preferences,
                ]))
                return
            }
            guard size == 92, character == changes["character"] as? String, settings["fps"] as? Int == 144,
                enabled("game"), enabled("typing"), displayLink == nil,
                window?.isVisible == false, !panel.isVisible
            else { return fail("Native patch lost data") }
            guard settings["language"] as? String == "zh-CN", menuHasNames(column: 1)
            else { return fail("Chinese menu failed") }
            guard try await checkKeycaps() else { return fail("Synthetic keycap bridge failed") }
            testReport += " / synthetic keycaps OK"
            var pad = [Float](repeating: 0, count: 21)
            pad[0] = 0.5
            pad[4] = 1
            let args = drawArguments(
                time: 10, x: 320, y: 210, display: NSSize(width: 1080, height: 720),
                character: character, size: size, pad: pad)
            let pose = try await view.callAsyncJavaScript(
                "return drawSample(...sample);",
                arguments: args, in: nil, contentWorld: .page)
            guard let frame = pose as? [Any], frame.count == 3, frame[1] is NSNumber, frame[2] is NSNumber
            else { return fail("Desktop frame bridge failed") }
            let report = try await main?.callAsyncJavaScript(
                """
                window.fuwaDesktopPad(state);
                window.fuwaDesktopPad(null);
                return window.fuwaDesktopCheck();
                """, arguments: ["state": pad], in: nil, contentWorld: .page)
            guard let check = report as? String, check.hasPrefix("Fuwa UI ready") else {
                return fail("UI refresh failed")
            }
            guard Placement.pet.patch(["target": "pad", "x": 0.3, "y": 0.2]) == nil,
                Placement.pad.patch(["target": "pad", "x": -0.1, "y": 0]) == nil,
                Placement.keyboard.patch(["target": "keyboard", "x": false, "y": 1]) == nil
            else { return fail("Invalid editor coordinates accepted") }
            requestTestPlacement(.pet)
        }
    }

    // All three message paths use the bundled HTML and an unordered
    // transparent window. No OS events, settings writes or permission calls.
    private func requestTestPlacement(_ target: Placement) {
        testTarget = target
        main?.callAsyncJavaScript(
            """
            const button = document.querySelector("#" + target + "Placement .desktopEdit");
            if (!button || button.hidden || document.querySelector(".desktopEdit[aria-busy]"))
              throw Error("Desktop editor entry unavailable");
            button.click();
            if (!button.hasAttribute("aria-busy")) throw Error("Desktop editor did not start");
            """,
            arguments: ["target": target.rawValue], in: nil, in: .page
        ) { [weak self] reply in
            if case .failure(let error) = reply { self?.fail(error) }
        }
    }

    private func simulatePlacement(_ host: PlacementWindow, browser: WKWebView) {
        guard host.target == testTarget, host.frame == host.display.frame, browser.bounds.size == host.frame.size,
            host.canBecomeKey, !host.isVisible, host.ignoresMouseEvents, !panel.isVisible, displayLink == nil
        else { return fail("Desktop editor window invariant failed") }
        browser.callAsyncJavaScript(
            """
            const token = document.getElementById("positionToken");
            const ghost = document.getElementById("positionGhost");
            const top = parseFloat(token.style.top);
            if (innerWidth !== w || innerHeight !== h) throw Error("Unexpected editor viewport");
            const style = getComputedStyle(ghost);
            if (showGhost ? style.borderStyle !== "dashed" || style.borderRadius !== "50%" ||
                ghost.hidden || ghost.textContent !== "键盘" || ghost.style.top !== token.style.top ||
                ghost.style.left !== token.style.left : style.display !== "none") throw Error("Wrong desktop placement ghost");
            window.dispatchEvent(new KeyboardEvent("keydown", {key:"ArrowUp"}));
            if (!(Math.abs(top - parseFloat(token.style.top) - 1) < .02)) throw Error("Editor nudge failed");
            window.dispatchEvent(new KeyboardEvent("keydown", {key:commit ? "Enter" : "Escape"}));
            """,
            arguments: [
                "w": host.frame.width, "h": host.frame.height, "commit": testTarget != .keyboard,
                "showGhost": testTarget == .pad,
            ],
            in: nil, in: .page
        ) { [weak self, weak host] reply in
            guard let self, let host, self.editor === host else { return }
            if case .failure(let error) = reply { self.fail(error) }
        }
    }

    private func verifyPlacement(_ result: EditResult) {
        guard result == (testTarget == .keyboard ? .cancel : .saved),
            !enabled("follow"), !enabled("game"), enabled("typing"), !enabled("keycaps"),
            let pet = settings["petPlacement"] as? Preferences, let y = pet["y"] as? Double, y > 0 && y < 1,
            let keyboard = settings["keyboardPlacement"] as? Preferences,
            keyboard["fixed"] as? Bool == true, keyboard["y"] as? Double == 1,
            let pad = settings["padPlacement"] as? Preferences, pad["fixed"] as? Bool == (testTarget == .pad),
            editor == nil, window?.isVisible == false, !panel.isVisible, panel.ignoresMouseEvents, displayLink == nil
        else { return fail("Desktop placement failed: \(testTarget.rawValue), \(result.rawValue)") }
        switch testTarget {
        case .pet: requestTestPlacement(.keyboard)
        case .keyboard: requestTestPlacement(.pad)
        case .pad:
            print(
                "WebKit OK · \(testReport) · settings + pad bridge OK · bilingual menus OK · desktop placement OK · windows hidden, ignoresMouseEvents"
            )
            exit(0)
        }
    }

    private func addStatusItem() {
        status = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
        status?.button?.image = NSImage(systemSymbolName: "fish.fill", accessibilityDescription: appName)
        menu()
        start()
    }

    private func menu() {
        status?.button?.toolTip = selectedName.map { appName + " · " + $0 } ?? appName
        status?.menu = makeStatusMenu()
    }

    private var selectedName: String? {
        characters.first(where: { $0[0] == character }).map { localized($0[1], $0[2]) }
    }

    private func makeStatusMenu() -> NSMenu {
        let list = NSMenu()
        list.delegate = self
        func item(
            _ text: String, _ action: Selector?, selected: Bool = false, key: String = "", in menu: NSMenu? = nil
        ) -> NSMenuItem {
            let entry = NSMenuItem(title: text, action: action, keyEquivalent: key)
            entry.target = self
            entry.state = selected ? .on : .off
            (menu ?? list).addItem(entry)
            return entry
        }
        func submenu(_ title: String) -> NSMenu {
            let group = NSMenu(title: title)
            item(title, nil).submenu = group
            return group
        }
        if editor != nil {
            _ = item(localized("取消定位", "Cancel placement"), #selector(cancelPlacement))
            _ = item(quitTitle, #selector(quit), key: "q")
            return list
        }
        _ = item(localized("打开主界面", "Open Main Window"), #selector(showMain))
        _ = item(paused ? localized("继续跟随", "Resume") : localized("暂停跟随", "Pause"), #selector(toggle))
        if enabled("keycaps") {
            _ = item(localized("关闭实际键位显示", "Turn off actual keys"), #selector(disableKeycaps))
        }
        if fileError {
            item(localized("本地设置文件不可用", "Local settings unavailable"), nil).isEnabled = false
        }
        _ = item(localized("跟随鼠标", "Follow pointer"), #selector(toggleFollow), selected: enabled("follow"))
        _ = item(localized("在桌面上调整", "Position on desktop"), #selector(positionPet))
        list.addItem(.separator())
        let roles = submenu(localized("角色 · ", "Character · ") + (selectedName ?? character))
        for row in characters {
            item(localized(row[1], row[2]), #selector(selectCharacter(_:)), selected: character == row[0], in: roles)
                .representedObject = row[0]
        }
        let sizes = submenu(localized("人偶大小 · ", "Size · ") + "\(size) px")
        for n in Set([48, 68, 92, 128, 168, size]).sorted() {
            item("\(n) px", #selector(selectSize(_:)), selected: size == n, in: sizes).tag = n
        }
        let language = submenu(localized("语言", "Language"))
        for (code, title) in [("auto", localized("跟随系统", "System default")), ("zh-CN", "简体中文"), ("en", "English")] {
            item(title, #selector(selectLanguage(_:)), selected: settings["language"] as? String == code, in: language)
                .representedObject = code
        }
        _ = item(localized("减少动态效果", "Reduce Motion"), #selector(toggleReduced), selected: enabled("reduced"))
        list.addItem(.separator())
        _ = item(quitTitle, #selector(quit), key: "q")
        return list
    }

    @objc private func selectSize(_ item: NSMenuItem) { apply(.patch(["size": item.tag])) }
    @objc private func selectCharacter(_ item: NSMenuItem) {
        if let key = item.representedObject as? String { apply(.patch(["character": key])) }
    }
    @objc private func selectLanguage(_ item: NSMenuItem) {
        if let code = item.representedObject as? String { apply(.patch(["language": code])) }
    }
    @objc private func positionPet() { apply(.edit(.pet)) }
    @objc private func cancelPlacement() { finishPlacement(.cancel) }
    @objc private func disableKeycaps() {
        clearKeyboard()
        apply(.patch(["keycaps": false]))
    }
    @objc private func toggleFollow() { apply(.patch(["follow": !enabled("follow"), "game": false])) }
    @objc private func toggleReduced() { apply(.patch(["reduced": !enabled("reduced")])) }
    func menuWillOpen(_ menu: NSMenu) {
        menuOpen = true
        clearKeyboard()
        buttonPulses = 0
        pacer.activate(at: CACurrentMediaTime())
    }
    func menuDidClose(_ menu: NSMenu) {
        menuOpen = false
        reset = true
    }

    @objc private func quit() { NSApp.terminate(nil) }
    @objc private func toggle() {
        paused.toggle()
        if paused {
            previewPad(nil)
            stop()
        } else {
            start()
        }
        menu()
        sendToMain()
    }
    private func start() {
        signals.useGamepad(wantsPad)
        // A short press can start and end between two idle refreshes.
        // Retain its button edge only, just like the anonymous key pulse.
        inputMonitor = NSEvent.addGlobalMonitorForEvents(
            matching: [.scrollWheel, .leftMouseDown, .rightMouseDown, .otherMouseDown]
        ) { [weak self] event in
            guard let self, self.displayLink != nil, !self.menuOpen, !self.paused else { return }
            if event.type == .scrollWheel {
                self.scrollAmount += event.scrollingDeltaY == 0 ? event.scrollingDeltaX : -event.scrollingDeltaY
            } else if (0...2).contains(event.buttonNumber) {
                self.buttonPulses |= 1 << event.buttonNumber
            }
        }
        selectScreen()
    }

    func applicationDidChangeScreenParameters(_ note: Notification) {
        if editor != nil { return finishPlacement(.cancel) }
        guard !testing, !paused, status != nil else { return }
        selectScreen()
    }

    private func selectScreen() {
        let screens = NSScreen.screens
        let number = NSDeviceDescriptionKey("NSScreenNumber")
        let pointer = PuppetPanel.display(at: NSEvent.mouseLocation, in: screens) ?? screens.first
        if !enabled("follow") {
            let id = parkedDisplay?.deviceDescription[number] as? NSNumber
            parkedDisplay = screens.first { $0.deviceDescription[number] as? NSNumber == id } ?? pointer
        }
        bindScreen(!enabled("game") && !deviceShowing ? parkedDisplay ?? pointer : pointer)
    }

    private func bindScreen(_ screen: NSScreen?) {
        let maximum = screen?.maximumFramesPerSecond ?? 0
        if let screen, screen === currentDisplay, screen.frame == displayBounds,
            maximum == maximumFPS, displayLink != nil
        { return }
        displayLink?.invalidate()
        displayLink = nil
        currentDisplay = screen
        displayBounds = screen?.frame ?? .zero
        maximumFPS = maximum > 0 ? maximum : 60
        reset = true
        pacer.discard()
        clearKeyboard()
        if panel?.isVisible == true { panel.orderOut(nil) }
        // AppKit notifies us again on reconnect. An offscreen window must
        // not keep a link to the previous display alive.
        guard let screen else {
            deviceShowing = false
            buttonPulses = 0
            scrollAmount = 0
            currentPad = nil
            return
        }
        let link = screen.displayLink(target: self, selector: #selector(frame(_:)))
        displayLink = link
        pacer.activate(at: CACurrentMediaTime())
        link.add(to: .main, forMode: .common)
    }
    private func stop() {
        signals.useGamepad(false)
        padSent = false
        bindScreen(nil)
        if let inputMonitor { NSEvent.removeMonitor(inputMonitor) }
        inputMonitor = nil
        panel?.prepareViewport(for: nil)
    }
    func applicationWillTerminate(_ note: Notification) {
        discardPlacement()
        stop()
    }

    // This read is optional. Do not request Accessibility permission or ask
    // for values, labels or selected text. A slow app cannot stall drawing.
    private func probeRole(at point: CGPoint, now: Double) {
        guard !probing, now - lastProbe > 0.16 else { return }
        lastProbe = now
        guard AXIsProcessTrusted(), let first = NSScreen.screens.first else {
            hint = 0
            return
        }
        let x = Float(point.x)
        let y = Float(first.frame.maxY - point.y)
        probing = true
        roleQueue.async { [weak self] in
            let source = AXUIElementCreateSystemWide()
            AXUIElementSetMessagingTimeout(source, 0.035)
            var at: AXUIElement?
            var next = 0
            if AXUIElementCopyElementAtPosition(source, x, y, &at) == .success, let at {
                AXUIElementSetMessagingTimeout(at, 0.035)
                var value: CFTypeRef?
                if AXUIElementCopyAttributeValue(at, kAXRoleAttribute as CFString, &value) == .success,
                    let role = value as? String
                {
                    if ["AXTextArea", "AXTextField", "AXStaticText", "AXLink", "AXComboBox"].contains(role) {
                        next = 1
                    }
                    if ["AXMenu", "AXMenuItem"].contains(role) {
                        next = 2
                    }
                }
            }
            let resolved = next
            DispatchQueue.main.async { [weak self] in
                guard let self else { return }
                self.probing = false
                let p = self.previousMouse
                self.hint = hypot(p.x - point.x, p.y - point.y) < 36 ? resolved : 0
            }
        }
    }

    private func previewPad(_ state: [Float]?) {
        guard let main, uiReady, window?.isVisible == true, window?.isMiniaturized == false else {
            // A disconnect while the panel is closed must clear its old
            // snapshot on reopen, even if the current state is nil.
            padSent = false
            return
        }
        guard !padPending, !padSent || lastPad != state else { return }
        padSent = true
        lastPad = state
        padPending = true
        main.callAsyncJavaScript(
            "window.fuwaDesktopPad(state);",
            arguments: ["state": state as Any? ?? NSNull()], in: nil, in: .page
        ) { [weak self] result in
            self?.padPending = false
            if case .failure(let error) = result { self?.fail(error) }
        }
    }

    @objc private func frame(_ link: CADisplayLink) {
        guard link === displayLink, !paused, !applying else { return }
        let time = CACurrentMediaTime()
        let pad = signals.controller(now: time)
        previewPad(pad)
        let mouse = NSEvent.mouseLocation
        if NSApp.isActive, let window, window.isVisible, window.isKeyWindow, window.frame.contains(mouse) {
            // Inside the active editor, use only the interactive stage. The
            // main page still receives the gamepad even with the overlay out.
            if panel.isVisible { panel.orderOut(nil) }
            pacer.discard()
            reset = true
            scrollAmount = 0
            buttonPulses = 0
            clearKeyboard()
            deviceShowing = false
            return
        }
        let listening = wantsKeyboard && !editorFront && !menuOpen && !IsSecureEventInputEnabled()
        let keys = signals.keyPulse(enabled: listening, modifiers: enabled("keycaps"))
        let buttons = menuOpen ? 0 : NSEvent.pressedMouseButtons & 7
        let padActive = pad?.enumerated().contains { abs($0.element) > ($0.offset < 4 ? 0.115 : 0.045) } ?? false
        // Keyboard and pad placements are normalized to the pointer's
        // screen. A parked puppet returns to its original screen afterwards.
        let device = enabled("game") || deviceShowing || keys || keyboardPulse || padActive
        if enabled("follow") || device {
            if !NSMouseInRect(mouse, displayBounds, false),
                let screen = PuppetPanel.display(at: mouse, in: NSScreen.screens), screen !== currentDisplay
            {
                let wake = keys || keyboardPulse
                bindScreen(screen)
                keyboardPulse = listening && wake
                // Keep the temporary display until the first WebKit result.
                // A second display tick can precede the "type"/"game" reply.
                if keyboardPulse || padActive { deviceShowing = true }
                return
            }
        } else if let parkedDisplay, parkedDisplay !== currentDisplay {
            bindScreen(parkedDisplay)
            return
        }
        if reset || mouse != previousMouse || buttons != previousButtons || buttons != 0
            || keys || buttonPulses != 0 || scrollAmount != 0 || padActive || (pad == nil) != (currentPad == nil)
        {
            pacer.activate(at: time)
        }
        keyboardPulse = listening && (keys || keyboardPulse)
        buttonPulses |= buttons & ~previousButtons
        previousMouse = mouse
        previousButtons = buttons
        currentPad = pad
        sampleTime = time

        let limit = FramePacer.limit(settings["fps"] as? Int ?? 0, display: maximumFPS)
        let rate = pacer.target(at: time, limit: limit, train: trainMode(settings))
        if rate != pacer.rate {
            // Keep sampling input at least 30 times per second on an idle
            // desktop. Only due frames cross the bridge to WebKit.
            let poll = Float(min(maximumFPS, max(30, rate)))
            link.preferredFrameRateRange = CAFrameRateRange(
                minimum: poll, maximum: Float(maximumFPS), preferred: poll)
        }
        if pacer.request(at: link.timestamp, rate: rate) { drawLatest() }
    }

    private func drawLatest() {
        let time = sampleTime
        let mouse = previousMouse
        let bounds = displayBounds
        let train = trainMode(settings)
        if reset { panel.prepareViewport(for: train ? bounds : nil) }
        let x = mouse.x - bounds.minX
        let y = bounds.maxY - mouse.y
        let fullscreen = signals.isFullscreen(enabled: enabled("fullscreen"), now: time)
        let reduce = enabled("reduced") || NSWorkspace.shared.accessibilityDisplayShouldReduceMotion
        let automatic = settings["avoid"] as? String != "show"
        if automatic { probeRole(at: mouse, now: time) }
        let avoid = menuOpen ? 2 : (automatic ? hint : 0)
        let args = drawArguments(
            time: time, x: x, y: y, display: bounds.size, character: character, size: size,
            buttons: previousButtons | buttonPulses, wheel: scrollAmount, reduced: reduce, reset: reset, avoid: avoid,
            keys: keyboardInput(fullscreen: fullscreen, avoid: avoid), fullscreen: fullscreen, pad: currentPad)
        reset = false
        scrollAmount = 0
        buttonPulses = 0
        keyboardPulse = false
        view.callAsyncJavaScript(
            drawScript,
            arguments: args, in: nil, in: .page
        ) { [weak self] result in
            guard let self else { return }
            if case .failure(let error) = result { return self.fail(error) }
            defer {
                if self.pacer.finish() { self.drawLatest() }
            }
            if self.paused || self.reset || self.applying { return }
            guard case .success(let value) = result, let sample = value as? [Any], sample.count == 4,
                let act = sample[0] as? String, let left = sample[1] as? NSNumber,
                let top = sample[2] as? NSNumber, let visible = sample[3] as? Bool
            else {
                return self.fail(
                    self.localized(
                        "人偶绘制器未返回有效位置。",
                        "The renderer did not return a valid position."))
            }
            if !train { self.panel.place(left: left.doubleValue, top: top.doubleValue, on: bounds) }
            if !self.panel.isVisible { self.panel.orderFrontRegardless() }
            self.keycapsVisible = visible
            self.deviceShowing = act == "type" || act == "game" || act == "sixseven"
            self.pacer.rendered(act, at: time)
        }
    }
}

@main
struct Launcher {
    @MainActor static func main() {
        let app = NSApplication.shared
        let delegate = FuwaApp()
        app.setActivationPolicy(.accessory)
        app.delegate = delegate
        withExtendedLifetime(delegate) { app.run() }
    }
}
