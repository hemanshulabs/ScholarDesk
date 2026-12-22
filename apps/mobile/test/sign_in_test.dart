import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:scholardesk_mobile/src/screens/sign_in_screen.dart';

void main() {
  testWidgets('Missing configuration cannot open a student preview', (
    tester,
  ) async {
    await tester.pumpWidget(
      MaterialApp(
        home: SignInScreen(
          oidcConfigured: false,
          onLiveSignIn: () async => fail('Unexpected authorization'),
        ),
      ),
    );
    expect(find.byType(TextField), findsNothing);
    expect(find.textContaining('Preview'), findsNothing);
    expect(
      tester
          .widget<FilledButton>(
            find.byWidgetPredicate((widget) => widget is FilledButton),
          )
          .onPressed,
      isNull,
    );
  });

  testWidgets('Only one browser request runs at a time on a small screen', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(320, 480);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);
    final pending = Completer<void>();
    var attempts = 0;
    await tester.pumpWidget(
      MaterialApp(
        home: SignInScreen(
          oidcConfigured: true,
          onLiveSignIn: () {
            attempts++;
            return pending.future;
          },
        ),
      ),
    );
    final button = find.text('Continue in browser');
    await tester.ensureVisible(button);
    await tester.tap(button);
    await tester.tap(button);
    await tester.pump();
    expect(attempts, 1);
    expect(find.byType(CircularProgressIndicator), findsOneWidget);
    expect(find.text('Continue in browser'), findsNothing);
    pending.complete();
    await tester.pumpAndSettle();
    expect(button, findsOneWidget);
  });
}
