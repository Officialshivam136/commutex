import 'dart:async';

/// Lets the HTTP layer announce "the server ended this session" without depending on any
/// feature code. The session controller listens and signs the user out.
class SessionExpiryBus {
  final _controller = StreamController<void>.broadcast();

  Stream<void> get stream => _controller.stream;

  void notifyExpired() {
    if (!_controller.isClosed) _controller.add(null);
  }

  void dispose() => _controller.close();
}
