import 'package:material_ui/material_ui.dart';
import 'package:mobile_scanner/mobile_scanner.dart';

import '../bits.dart';
import '../eid.dart';
import '../kit/ui.dart';
import 'chute.dart';

/// Reads the barcodes printed on tags and their packaging, one after another. A phone cannot read the chip inside the tag.
class CameraPage extends StatefulWidget {
  const CameraPage({super.key, required this.onNumber});
  final Future<Entry> Function(String) onNumber;
  @override
  State<CameraPage> createState() => _CameraPageState();
}

class _CameraPageState extends State<CameraPage> {
  final camera = MobileScannerController(detectionSpeed: DetectionSpeed.normal, detectionTimeoutMs: 400);
  final seen = <String>{};
  Entry? last;
  int saved = 0;
  @override
  void dispose() {
    camera.dispose();
    super.dispose();
  }

  Future<void> found(BarcodeCapture c) async {
    for (final b in c.barcodes) {
      final e = parseEid(b.rawValue ?? '');
      // The camera reports the same barcode many times a second.
      if (!e.ok || !seen.add(e.number!)) continue;
      final r = await widget.onNumber(e.number!);
      if (!mounted) return;
      setState(() {
        last = r;
        if (r.id != null) saved++;
      });
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
        appBar: AppBar(title: const Text('Scan barcodes'), actions: [IconButton(tooltip: 'Light', icon: const Icon(Icons.flashlight_on_outlined), onPressed: camera.toggleTorch)]),
        body: Column(children: [
          Expanded(child: MobileScanner(controller: camera, onDetect: found, errorBuilder: (_, e) => PageBody(children: [Notice(e.errorCode == MobileScannerErrorCode.permissionDenied ? 'Allow the camera for this app in your phone settings, then come back.' : 'The camera could not start. You can still type the number.', tone: Tone.warn)]))),
          SafeArea(
            top: false,
            child: Padding(
              padding: const EdgeInsets.all(18),
              child: Semantics(liveRegion: true, child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, spacing: 8, children: last == null ? const [Text('Point the camera at the barcode printed on the tag or its bag. Each new number is saved with the group details.')] : [EidPlate(last!.eid, official: last!.id != null), StatusText(last!.problem ?? 'Saved', last!.id == null ? Tone.bad : last!.problem == null ? Tone.good : Tone.warn), Text('$saved saved')])),
            ),
          ),
        ]),
      );
}
