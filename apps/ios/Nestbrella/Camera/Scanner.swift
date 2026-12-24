import AVFoundation
import NestCircle
import SwiftUI
import VisionKit

/// The system's on-device reader for barcodes, QR labels and printed text. No picture is kept or sent.
struct ScannerView: UIViewControllerRepresentable {
    enum Mode { case products, labels }
    enum Reading { case barcode(String), text(String) }
    var mode: Mode
    /// Something new came into view.
    var onRead: (Reading) -> Void = { _ in }
    /// Every label in view with its middle, in this view's coordinates.
    var onLabels: ([Pointer.Seen]) -> Void = { _ in }

    @MainActor static var isReady: Bool { DataScannerViewController.isSupported && DataScannerViewController.isAvailable }

    /// Asks for the camera the first time. Returns false when it cannot be used.
    @MainActor static func allowCamera() async -> Bool {
        guard DataScannerViewController.isSupported else { return false }
        return await AVCaptureDevice.requestAccess(for: .video)
    }

    func makeUIViewController(context: Context) -> DataScannerViewController {
        let types: Set<DataScannerViewController.RecognizedDataType> = mode == .labels
            ? [.barcode(symbologies: [.qr])]
            : [.barcode(symbologies: [.ean13, .ean8, .upce, .code128]), .text()]
        let c = DataScannerViewController(recognizedDataTypes: types, qualityLevel: .balanced, recognizesMultipleItems: true,
                                          isHighFrameRateTrackingEnabled: mode == .labels, isGuidanceEnabled: false, isHighlightingEnabled: false)
        c.delegate = context.coordinator
        return c
    }
    func updateUIViewController(_ c: DataScannerViewController, context: Context) {
        context.coordinator.parent = self
        if !c.isScanning { try? c.startScanning() }
    }
    static func dismantleUIViewController(_ c: DataScannerViewController, coordinator: Coordinator) { c.stopScanning() }
    func makeCoordinator() -> Coordinator { Coordinator(self) }

    @MainActor final class Coordinator: NSObject, DataScannerViewControllerDelegate {
        var parent: ScannerView
        init(_ parent: ScannerView) { self.parent = parent }

        func dataScanner(_ s: DataScannerViewController, didAdd added: [RecognizedItem], allItems: [RecognizedItem]) { read(added); report(allItems) }
        func dataScanner(_ s: DataScannerViewController, didUpdate updated: [RecognizedItem], allItems: [RecognizedItem]) {
            // Text sharpens while it stays in view. A barcode counts only when it arrives.
            read(updated.filter { if case .text = $0 { return true } else { return false } })
            report(allItems)
        }
        func dataScanner(_ s: DataScannerViewController, didRemove removed: [RecognizedItem], allItems: [RecognizedItem]) { report(allItems) }

        private func read(_ items: [RecognizedItem]) {
            for item in items {
                switch item {
                case .barcode(let b): if let code = b.payloadStringValue { parent.onRead(.barcode(code)) }
                case .text(let t): parent.onRead(.text(t.transcript))
                @unknown default: break
                }
            }
        }
        private func report(_ items: [RecognizedItem]) {
            guard parent.mode == .labels else { return }
            parent.onLabels(items.compactMap { item in
                guard case .barcode(let b) = item, let code = b.payloadStringValue else { return nil }
                let k = b.bounds
                return Pointer.Seen(payload: code, x: (k.topLeft.x + k.topRight.x + k.bottomLeft.x + k.bottomRight.x) / 4,
                                    y: (k.topLeft.y + k.topRight.y + k.bottomLeft.y + k.bottomRight.y) / 4)
            })
        }
    }
}

/// The phone's light, and a guess at whether the picture is too dark to read.
@MainActor enum Torch {
    private static var camera: AVCaptureDevice? { AVCaptureDevice.default(for: .video) }
    static var isOn: Bool { camera?.torchMode == .on }
    static var tooDark: Bool {
        guard let camera, camera.hasTorch, camera.torchMode == .off else { return false }
        return camera.iso >= camera.activeFormat.maxISO * 0.85
    }
    static func set(_ on: Bool) {
        guard let camera, camera.hasTorch, (try? camera.lockForConfiguration()) != nil else { return }
        camera.torchMode = on ? .on : .off
        camera.unlockForConfiguration()
    }
}

/// A plain camera picture for the outdoor view. Nothing is read from it or recorded.
struct CameraPicture: UIViewRepresentable {
    final class Preview: UIView {
        override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
        private let session = AVCaptureSession()
        private let queue = DispatchQueue(label: "nestbrella.camera")
        func start() {
            guard let camera = AVCaptureDevice.default(for: .video), let input = try? AVCaptureDeviceInput(device: camera),
                  session.canAddInput(input) else { return }
            session.addInput(input)
            let layer = layer as! AVCaptureVideoPreviewLayer
            layer.session = session
            layer.videoGravity = .resizeAspectFill
            queue.async { [session] in session.startRunning() }
        }
        func stop() { queue.async { [session] in session.stopRunning() } }
    }
    func makeUIView(context: Context) -> Preview { let v = Preview(); v.start(); return v }
    func updateUIView(_ v: Preview, context: Context) {}
    static func dismantleUIView(_ v: Preview, coordinator: ()) { v.stop() }
}
