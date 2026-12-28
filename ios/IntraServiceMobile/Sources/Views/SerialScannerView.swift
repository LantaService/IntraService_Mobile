@preconcurrency import AVFoundation
import os
import SwiftUI
import UIKit

@MainActor
final class SerialCameraController: NSObject, ObservableObject, AVCaptureVideoDataOutputSampleBufferDelegate {
    @Published var foundSerial: String = ""
    @Published var statusText: String = "Наведите камеру на штрихкод или шильдик S/N"
    @Published var torchOn: Bool = false
    @Published var zoomFactor: CGFloat = 1.0

    let session = AVCaptureSession()
    private let videoOutput = AVCaptureVideoDataOutput()
    private let sessionQueue = DispatchQueue(label: "intra.serial.camera.session")
    private let sampleQueue = DispatchQueue(label: "intra.serial.camera.sample")
    private let ciContext = CIContext()
    private var activeDevice: AVCaptureDevice?
    private let lastScanLock = OSAllocatedUnfairLock(initialState: Date.distantPast)
    private let isAnalyzingLock = OSAllocatedUnfairLock(initialState: false)
    private var isConfigured = false

    func start() {
        sessionQueue.async { [weak self] in
            guard let self else { return }
            if !self.isConfigured {
                self.session.beginConfiguration()
                self.session.sessionPreset = .hd1280x720
                if let device = AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back),
                   let input = try? AVCaptureDeviceInput(device: device),
                   self.session.canAddInput(input) {
                    self.session.addInput(input)
                    try? device.lockForConfiguration()
                    if device.isAutoFocusRangeRestrictionSupported {
                        device.autoFocusRangeRestriction = .near
                    }
                    if device.isFocusModeSupported(.continuousAutoFocus) {
                        device.focusMode = .continuousAutoFocus
                    }
                    device.unlockForConfiguration()
                    Task { @MainActor [weak self] in
                        self?.activeDevice = device
                    }
                }
                self.videoOutput.setSampleBufferDelegate(self, queue: self.sampleQueue)
                self.videoOutput.alwaysDiscardsLateVideoFrames = true
                if self.session.canAddOutput(self.videoOutput) {
                    self.session.addOutput(self.videoOutput)
                }
                if let conn = self.videoOutput.connection(with: .video), conn.isVideoOrientationSupported {
                    conn.videoOrientation = .portrait
                }
                self.session.commitConfiguration()
                self.isConfigured = true
            }
            if !self.session.isRunning {
                self.session.startRunning()
            }
        }
    }

    func stop() {
        sessionQueue.async { [weak self] in
            guard let self else { return }
            if self.session.isRunning {
                self.session.stopRunning()
            }
        }
    }

    func toggleTorch() {
        guard let device = activeDevice ?? AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back),
              device.hasTorch else { return }
        let nextTorch = !torchOn
        sessionQueue.async { [weak self] in
            do {
                try device.lockForConfiguration()
                device.torchMode = nextTorch ? .on : .off
                device.unlockForConfiguration()
                Task { @MainActor [weak self] in
                    self?.torchOn = nextTorch
                }
            } catch {}
        }
    }

    func setZoom(_ factor: CGFloat) {
        guard let device = activeDevice ?? AVCaptureDevice.default(.builtInWideAngleCamera, for: .video, position: .back) else { return }
        let clamped = min(max(1.0, factor), device.activeFormat.videoMaxZoomFactor)
        zoomFactor = clamped
        sessionQueue.async {
            do {
                try device.lockForConfiguration()
                device.videoZoomFactor = clamped
                device.unlockForConfiguration()
            } catch {}
        }
    }

    nonisolated func captureOutput(_ output: AVCaptureOutput, didOutput sampleBuffer: CMSampleBuffer, from connection: AVCaptureConnection) {
        let now = Date()
        let shouldCheckTime = lastScanLock.withLock { last -> Bool in
            guard now.timeIntervalSince(last) > 0.75 else { return false }
            last = now
            return true
        }
        guard shouldCheckTime,
              let pixelBuf = CMSampleBufferGetImageBuffer(sampleBuffer) else {
            return
        }
        let acquired = isAnalyzingLock.withLock { analyzing -> Bool in
            if analyzing { return false }
            analyzing = true
            return true
        }
        guard acquired else { return }
        let ciImg = CIImage(cvPixelBuffer: pixelBuf)
        guard let cgImg = ciContext.createCGImage(ciImg, from: ciImg.extent) else {
            isAnalyzingLock.withLock { $0 = false }
            return
        }
        Task { [weak self] in
            let res = await EquipmentScanParser.scanBarcodesAndOcr(cgImage: cgImg, orientation: .up)
            guard let self else { return }
            await MainActor.run {
                if let res {
                    self.foundSerial = res.serialNumber
                    self.statusText = "Найден S/N: \(res.serialNumber)"
                }
                self.isAnalyzingLock.withLock { $0 = false }
            }
        }
    }
}

struct CameraPreviewLayerView: UIViewRepresentable {
    let session: AVCaptureSession

    func makeUIView(context: Context) -> PreviewUIView {
        let v = PreviewUIView()
        v.previewLayer.session = session
        v.previewLayer.videoGravity = .resizeAspectFill
        return v
    }

    func updateUIView(_ uiView: PreviewUIView, context: Context) {}

    final class PreviewUIView: UIView {
        override class var layerClass: AnyClass { AVCaptureVideoPreviewLayer.self }
        var previewLayer: AVCaptureVideoPreviewLayer { layer as! AVCaptureVideoPreviewLayer }
    }
}

struct SerialScannerView: View {
    let initialSerial: String
    let onConfirm: (String) -> Void
    let onCancel: () -> Void

    @StateObject private var camera = SerialCameraController()
    @State private var manualInput: String = ""

    var body: some View {
        NavigationStack {
            VStack(spacing: 12) {
                ZStack {
                    CameraPreviewLayerView(session: camera.session)
                        .frame(height: 290)
                        .clipShape(RoundedRectangle(cornerRadius: 8, style: .continuous))
                    RoundedRectangle(cornerRadius: 8, style: .continuous)
                        .stroke(IntraColors.brandCyan, lineWidth: 2)
                        .padding(.horizontal, 28)
                        .padding(.vertical, 76)
                }

                HStack(spacing: 10) {
                    Button {
                        camera.setZoom(camera.zoomFactor < 1.5 ? 2.0 : 1.0)
                    } label: {
                        Label(camera.zoomFactor < 1.5 ? "1x" : "2x", systemImage: "magnifyingglass")
                    }
                    .buttonStyle(.bordered)

                    Button {
                        camera.toggleTorch()
                    } label: {
                        Label(camera.torchOn ? "Фонарик ВКЛ" : "Фонарик", systemImage: camera.torchOn ? "flashlight.on.fill" : "flashlight.off.fill")
                    }
                    .buttonStyle(.bordered)
                }

                Text(camera.statusText)
                    .font(.footnote.weight(.medium))
                    .foregroundColor(IntraColors.skyText)
                    .padding(10)
                    .frame(maxWidth: .infinity)
                    .background(IntraColors.skyTint)
                    .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))

                VStack(alignment: .leading, spacing: 6) {
                    Text("Серийный номер (автозамена O -> 0):")
                        .font(.caption.bold())
                        .foregroundColor(IntraColors.textPrimary)
                    TextField("Например: CNG9D4V0G3", text: $manualInput)
                        .textInputAutocapitalization(.characters)
                        .autocorrectionDisabled()
                        .padding(12)
                        .background(IntraColors.surfaceMuted)
                        .clipShape(RoundedRectangle(cornerRadius: 6, style: .continuous))
                        .overlay(RoundedRectangle(cornerRadius: 6, style: .continuous).stroke(IntraColors.subtleBorder, lineWidth: 1))
                }

                Button {
                    let normalized = EquipmentScanParser.normalizePrinterSerial(manualInput.isEmpty ? camera.foundSerial : manualInput)
                    onConfirm(normalized)
                } label: {
                    Text("Применить S/N")
                        .font(.headline)
                        .frame(maxWidth: .infinity)
                        .frame(minHeight: 48)
                }
                .buttonStyle(.borderedProminent)
                .tint(IntraColors.brandPrimary)
                .disabled(manualInput.trimmingCharacters(in: .whitespaces).isEmpty && camera.foundSerial.isEmpty)

                Spacer()
            }
            .padding(16)
            .background(IntraColors.backgroundIce)
            .navigationTitle("Сканировать серийный номер")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Отмена") {
                        camera.stop()
                        onCancel()
                    }
                }
            }
            .onAppear {
                manualInput = initialSerial
                camera.start()
            }
            .onDisappear {
                camera.stop()
            }
            .onChange(of: camera.foundSerial) { val in
                if !val.isEmpty {
                    manualInput = val
                }
            }
        }
    }
}
