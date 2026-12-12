import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/image_picker_photo_picker.dart';
import '../domain/photo_picker.dart';

final photoPickerProvider =
    Provider<PhotoPicker>((ref) => ImagePickerPhotoPicker());
