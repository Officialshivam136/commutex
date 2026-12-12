import 'dart:typed_data';

enum PhotoSource { gallery, camera }

class PickedPhoto {
  const PickedPhoto(this.bytes, this.contentType);

  final Uint8List bytes;

  /// image/jpeg, image/png or image/webp (sniffed from the bytes, not trusted from the file name).
  final String contentType;
}

/// Chooses a photo from the gallery or camera. An interface so screens can be tested without a device.
abstract class PhotoPicker {
  /// Null when the person cancels.
  Future<PickedPhoto?> pick(PhotoSource source);
}

/// Works out the image type from the first bytes. Anything unrecognised is reported as
/// `application/octet-stream`, which the server will refuse.
String sniffImageType(Uint8List b) {
  if (b.length >= 3 && b[0] == 0xFF && b[1] == 0xD8 && b[2] == 0xFF) {
    return 'image/jpeg';
  }
  if (b.length >= 8 &&
      b[0] == 0x89 &&
      b[1] == 0x50 &&
      b[2] == 0x4E &&
      b[3] == 0x47 &&
      b[4] == 0x0D &&
      b[5] == 0x0A &&
      b[6] == 0x1A &&
      b[7] == 0x0A) {
    return 'image/png';
  }
  if (b.length >= 12 &&
      b[0] == 0x52 &&
      b[1] == 0x49 &&
      b[2] == 0x46 &&
      b[3] == 0x46 && // "RIFF"
      b[8] == 0x57 &&
      b[9] == 0x45 &&
      b[10] == 0x42 &&
      b[11] == 0x50) {
    // "WEBP"
    return 'image/webp';
  }
  return 'application/octet-stream';
}
