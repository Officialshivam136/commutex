import 'dart:typed_data';

import 'package:commutex/features/profile/domain/photo_picker.dart';
import 'package:flutter_test/flutter_test.dart';

import '../../helpers/fakes.dart';

void main() {
  group(
      'sniffImageType (the type comes from the bytes, never from a file name)',
      () {
    test('recognises JPEG, PNG and WebP', () {
      expect(sniffImageType(Uint8List.fromList([0xFF, 0xD8, 0xFF, 0xE0, 0x00])),
          'image/jpeg');
      expect(sniffImageType(tinyPng), 'image/png');
      final webp = Uint8List.fromList(
          [...'RIFF'.codeUnits, 0, 0, 0, 0, ...'WEBP'.codeUnits, 0]);
      expect(sniffImageType(webp), 'image/webp');
    });

    test('reports anything else as octet-stream, which the server refuses', () {
      expect(sniffImageType(Uint8List.fromList('GIF89a....'.codeUnits)),
          'application/octet-stream');
      expect(
          sniffImageType(
              Uint8List.fromList('<svg xmlns="..."></svg>'.codeUnits)),
          'application/octet-stream');
      expect(sniffImageType(Uint8List.fromList('%PDF-1.7'.codeUnits)),
          'application/octet-stream');
    });

    test('does not read past short input', () {
      expect(sniffImageType(Uint8List(0)), 'application/octet-stream');
      expect(sniffImageType(Uint8List.fromList([0xFF, 0xD8])),
          'application/octet-stream');
      expect(sniffImageType(Uint8List.fromList([0x89, 0x50, 0x4E, 0x47])),
          'application/octet-stream');
      expect(sniffImageType(Uint8List.fromList('RIFF....WEB'.codeUnits)),
          'application/octet-stream');
    });

    test('a RIFF container that is not WebP is not accepted', () {
      final wav = Uint8List.fromList(
          [...'RIFF'.codeUnits, 0, 0, 0, 0, ...'WAVE'.codeUnits]);
      expect(sniffImageType(wav), 'application/octet-stream');
    });
  });
}
