import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:scholardesk_mobile/src/screens/live_home_screen.dart';
import 'package:scholardesk_mobile/src/screens/live_documents_screen.dart';
import 'package:scholardesk_mobile/src/screens/live_schemes_screen.dart';
import 'package:scholardesk_mobile/src/screens/student_profile_screen.dart';

const origin = 'https://example.test';
const file = {
  'title': 'Income certificate',
  'fileName': 'income.pdf',
  'sizeBytes': 1024,
  'version': 1,
  'academicYear': '2026-27',
  'previewUrl': '/api/documents/upload/12/preview',
  'verificationStatus': 'verified',
};
const data = {
  'academicYear': '2026-27',
  'summary': {
    'mandatoryReady': 1,
    'mandatoryTotal': 1,
    'conditional': 0,
    'eligible': 1,
  },
  'documents': [
    {
      ...file,
      'status': 'verified',
      'source': 'upload',
      'locked': true,
      'mandatory': true,
    },
    {'title': 'Optional file', 'status': 'missing', 'mandatory': false},
  ],
  'history': [file],
  'profile': {
    'fullName': 'Test Student',
    'department': 'Civil Engineering',
    'academicYear': '2026-27',
    'yearOfStudy': 'FY',
    'source': 'cap-excel',
    'erpStudentId': 'A123',
    'familyIncome': 125000,
  },
  'applications': [],
  'schemes': [
    {
      'name': 'Tuition support',
      'schemeCode': 'A1',
      'department': 'Education',
      'outcome': 'eligible',
      'reasons': [],
      'missingDocuments': [],
      'tuitionFeePercent': 100,
      'maintenanceAllowance': 0,
      'developmentFeePercent': 0,
      'examFeePercent': 0,
    },
  ],
};

void main() {
  testWidgets('Student screens use linked data at narrow phone width', (
    tester,
  ) async {
    tester.view.physicalSize = const Size(320, 740);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    final requests = <String>[];
    final pages = <int>[];
    const channel = MethodChannel('scholardesk/pdf');
    tester.binding.defaultBinaryMessenger.setMockMethodCallHandler(channel, (
      call,
    ) async {
      pages.add(call.arguments['index']);
      return {
        'count': 2,
        'image': base64Decode(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIW2P4//8/AwAI/AL+KDvOOAAAAABJRU5ErkJggg==',
        ),
      };
    });
    await http.runWithClient(
      () async {
        Future<void> show(Widget screen) async {
          await tester.pumpWidget(MaterialApp(home: Scaffold(body: screen)));
          await tester.pumpAndSettle();
        }

        await show(
          LiveHomeScreen(
            apiBaseUrl: origin,
            accessToken: 'token',
            onOpenDocuments: () {},
            onOpenProfile: () {},
            onOpenStatus: () {},
            onOpenSchemes: () {},
            onSignOut: () {},
          ),
        );
        expect(find.text('Explore scholarships'), findsOneWidget);
        await show(
          StudentProfileScreen(
            apiBaseUrl: origin,
            accessToken: 'token',
            roleLabel: 'Student',
            onSignOut: () {},
          ),
        );
        expect(find.text('A123'), findsOneWidget);
        await show(
          const LiveSchemesScreen(apiBaseUrl: origin, accessToken: 'token'),
        );
        expect(find.text('Tuition support'), findsOneWidget);
        await tester.enterText(find.byType(TextField), 'unmatched');
        await tester.pumpAndSettle();
        expect(find.text('No matching schemes'), findsOneWidget);
        await show(
          const LiveDocumentsScreen(apiBaseUrl: origin, accessToken: 'token'),
        );
        expect(find.text('Replace PDF'), findsNothing);
        await tester.tap(find.text('Uploads 1'));
        await tester.pumpAndSettle();
        await tester.tap(find.text('View PDF'));
        await tester.pumpAndSettle();
        expect(find.text('Page 1 of 2'), findsOneWidget);
        await tester.tap(find.byTooltip('Next page'));
        await tester.pumpAndSettle();
        expect(find.text('Page 2 of 2'), findsOneWidget);
        expect(pages, [0, 1]);
        expect(requests, ['Bearer token']);
      },
      () => MockClient((request) async {
        if (request.url.path == file['previewUrl']) {
          requests.add(request.headers['Authorization']!);
          return http.Response(
            '%PDF-1.4',
            200,
            headers: {'content-type': 'application/pdf'},
          );
        }
        return http.Response(jsonEncode(data), 200);
      }),
    );
  });
}
