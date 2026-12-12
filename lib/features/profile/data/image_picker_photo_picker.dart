import 'package:image_picker/image_picker.dart';

import '../domain/photo_picker.dart';

/// [PhotoPicker] backed by the platform photo picker. The image is downscaled before it leaves the
/// phone (the server crops and re-encodes it again and strips all metadata). No storage or camera
/// permission is declared by the app: gallery uses the system picker, and the camera uses the system
/// camera app.
class ImagePickerPhotoPicker implements PhotoPicker {
  ImagePickerPhotoPicker([ImagePicker? picker])
      : _picker = picker ?? ImagePicker();

  final ImagePicker _picker;

  @override
  Future<PickedPhoto?> pick(PhotoSource source) async {
    final file = await _picker.pickImage(
      source: source == PhotoSource.camera
          ? ImageSource.camera
          : ImageSource.gallery,
      maxWidth: 1024,
      maxHeight: 1024,
      imageQuality: 85,
      preferredCameraDevice: CameraDevice.front,
    );
    if (file == null) return null;
    final bytes = await file.readAsBytes();
    return PickedPhoto(bytes, sniffImageType(bytes));
  }
}
