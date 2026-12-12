import 'dart:typed_data';

/// True if [b] starts like a JPEG file.
bool isJpeg(Uint8List b) =>
    b.length > 3 && b[0] == 0xff && b[1] == 0xd8 && b[2] == 0xff;

/// Returns [b] without its Exif/XMP/comment segments, which can carry GPS position and camera
/// details. Image data and colour information are left alone. The server refuses photos that
/// still contain Exif.
Uint8List stripJpegMetadata(Uint8List b) {
  if (!isJpeg(b)) return b;
  final out = BytesBuilder(copy: false)..add(b.sublist(0, 2));
  var i = 2;
  while (i + 4 <= b.length && b[i] == 0xff) {
    final marker = b[i + 1];
    if (marker == 0xda) break; // start of scan: the rest is image data
    final length = (b[i + 2] << 8) | b[i + 3];
    final end = i + 2 + length;
    if (end > b.length) break;
    // APP1 (Exif, XMP), APP13 (Photoshop) and COM (comments) are dropped.
    final drop = marker == 0xe1 || marker == 0xed || marker == 0xfe;
    if (!drop) out.add(b.sublist(i, end));
    i = end;
  }
  out.add(b.sublist(i));
  return out.takeBytes();
}
