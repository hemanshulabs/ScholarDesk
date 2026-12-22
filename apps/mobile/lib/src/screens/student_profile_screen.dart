import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

import '../format.dart';
import '../theme.dart';
import '../widgets.dart';
import '../student_summary.dart';

class StudentProfileScreen extends StatefulWidget {
  const StudentProfileScreen({
    super.key,
    required this.apiBaseUrl,
    required this.accessToken,
    required this.roleLabel,
    required this.onSignOut,
    this.onOpenDocuments,
    this.showBackButton = false,
    this.onRefreshToken,
  });

  final String apiBaseUrl;
  final String accessToken;
  final String roleLabel;
  final VoidCallback onSignOut;
  final VoidCallback? onOpenDocuments;
  final bool showBackButton;
  final Future<String?> Function()? onRefreshToken;

  @override
  State<StudentProfileScreen> createState() => _StudentProfileScreenState();
}

class _StudentProfileScreenState extends State<StudentProfileScreen> {
  bool _loading = true;
  bool _unlinked = false;
  String? _error;
  Map<String, dynamic>? _profile;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load({bool allowRefresh = true, String? overrideToken}) async {
    setState(() {
      _loading = true;
      _unlinked = false;
      _error = null;
    });
    final token = overrideToken ?? widget.accessToken;
    final client = http.Client();
    try {
      final request =
          http.Request(
              'GET',
              Uri.parse(widget.apiBaseUrl).resolve('/api/student/profile'),
            )
            ..followRedirects = false
            ..headers['Authorization'] = 'Bearer $token';
      final response = await client
          .send(request)
          .then(http.Response.fromStream)
          .timeout(const Duration(seconds: 8));

      if (!mounted) return;
      if (response.statusCode == 404) {
        setState(() {
          _unlinked = true;
          _loading = false;
        });
        return;
      }
      if (response.statusCode == 401) {
        if (allowRefresh && widget.onRefreshToken != null) {
          final nextToken = await widget.onRefreshToken!();
          if (nextToken != null && mounted) {
            await _load(allowRefresh: false, overrideToken: nextToken);
            return;
          }
        }
        widget.onSignOut();
        return;
      }
      if (response.statusCode != 200) {
        setState(() {
          _error =
              'Could not load your student profile (HTTP ${response.statusCode}). Try again.';
          _loading = false;
        });
        return;
      }
      final body = jsonDecode(response.body) as Map<String, dynamic>;
      setState(() {
        _profile = body['profile'] as Map<String, dynamic>?;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Network error while loading your profile.';
        _loading = false;
      });
    } finally {
      client.close();
    }
  }

  Color _statusColor(String status) {
    return switch (status) {
      'verified' => AppColors.success,
      'flagged' || 'missing' || 'expired' => AppColors.danger,
      _ => AppColors.warning,
    };
  }

  String _initials(String name) {
    final parts = name.trim().split(RegExp(r'\s+')).where((p) => p.isNotEmpty);
    if (parts.isEmpty) return 'S';
    return parts.take(2).map((p) => p[0].toUpperCase()).join();
  }

  List<Widget> _details(Map<String, dynamic> p) {
    final name = p['fullName'] as String;
    final status = p['verificationStatus'] ?? 'pending';
    final records = (p['academicRecords'] as List?) ?? [];
    final files = (p['documents'] as List?) ?? [];
    Widget group(Map<String, dynamic> fields) => SheetCard(
      radius: 18,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
      child: Column(
        children: [
          for (var i = 0; i < fields.length; i++)
            KvRow(
              fields.keys.elementAt(i),
              '${fields.values.elementAt(i) ?? 'Not provided'}',
              isLast: i == fields.length - 1,
            ),
        ],
      ),
    );
    return [
      StudentSummary(
        label: '${widget.roleLabel} · ${p['academicYear']}',
        title: name,
        detail: [
          p['department'],
          p['yearOfStudy'],
        ].whereType<String>().join(' · '),
        symbol: CircleAvatar(
          radius: 26,
          backgroundColor: const Color(0xffcef4df),
          foregroundColor: AppColors.primary,
          child: Text(
            _initials(name),
            style: const TextStyle(
              fontSize: 17,
              fontWeight: FontWeight.w700,
              letterSpacing: -0.2,
            ),
          ),
        ),
        footer: Align(
          alignment: Alignment.centerLeft,
          child: DecoratedBox(
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(999),
            ),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
              child: StatusBadge(
                label: 'Profile · ${titleStatus(status)}',
                color: _statusColor(status),
              ),
            ),
          ),
        ),
      ),
      if (p['verificationRemarks'] != null)
        Padding(
          padding: const EdgeInsets.only(top: 12),
          child: Text('Office note · ${p['verificationRemarks']}'),
        ),
      const StudentSection('Admission'),
      group({
        p['source'] == 'cap-excel' ? 'Application ID' : 'Student ID':
            p['erpStudentId'],
        'Admission no.': p['admissionNumber'],
        'Year of admission': p['admissionYear'],
        'Entry type': p['admissionType'],
        'Course': p['course'],
      }),
      const StudentSection('Scholarship details'),
      group({
        'Category': p['category'],
        if (p['subCategory'] != null) 'Subcategory': p['subCategory'],
        'Annual family income': p['familyIncome'] == null
            ? null
            : formatInr(p['familyIncome']),
      }),
      if (widget.onOpenDocuments != null) ...[
        const SizedBox(height: 12),
        LoadingOutlinedButton(
          label: 'My documents',
          icon: Icons.folder_open_outlined,
          onPressed: widget.onOpenDocuments,
        ),
      ],
      const StudentSection('Personal details'),
      group({
        'Email': p['email'],
        'Phone': p['phone'],
        if (p['dateOfBirth'] != null) 'Date of birth': p['dateOfBirth'],
      }),
      if (records.isNotEmpty) ...[
        const StudentSection('Academic records'),
        _AcademicRecordsCard(records: records),
      ],
      if (files.isNotEmpty) ...[
        const StudentSection('College documents · Read only'),
        _ErpDocumentsCard(documents: files, statusColor: _statusColor),
      ],
    ];
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.canvas,
      body: SafeArea(
        child: _loading
            ? const Center(
                child: CircularProgressIndicator(color: AppColors.primary),
              )
            : RefreshIndicator(
                color: AppColors.primary,
                onRefresh: _load,
                child: ListView(
                  padding: const EdgeInsets.fromLTRB(20, 16, 20, 32),
                  children: [
                    Row(
                      children: [
                        if (widget.showBackButton) ...[
                          CircleIconButton(
                            icon: Icons.arrow_back_rounded,
                            tooltip: 'Back',
                            onTap: () => Navigator.of(context).pop(),
                          ),
                          const SizedBox(width: 14),
                        ],
                        const Expanded(
                          child: Text(
                            'Profile',
                            style: TextStyle(
                              fontSize: 28,
                              fontWeight: FontWeight.w700,
                              letterSpacing: -0.7,
                              color: AppColors.ink,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 20),

                    if (_error != null)
                      StateNoticeCard(
                        icon: Icons.error_outline,
                        color: AppColors.danger,
                        title: 'Could not load profile',
                        message: _error!,
                        actionLabel: 'Retry',
                        onAction: _load,
                      )
                    else if (_unlinked || _profile == null)
                      StateNoticeCard(
                        icon: Icons.badge_outlined,
                        color: AppColors.warning,
                        title: 'Student profile pending',
                        message:
                            'Open Home to complete your profile. Contact the scholarship office if your Application ID is missing.',
                        actionLabel: 'Check again',
                        onAction: _load,
                      )
                    else ...[
                      ..._details(_profile!),
                    ],

                    const SizedBox(height: 24),
                    LoadingOutlinedButton(
                      label: 'Sign out',
                      icon: Icons.logout_rounded,
                      foregroundColor: AppColors.danger,
                      onPressed: widget.onSignOut,
                    ),
                  ],
                ),
              ),
      ),
    );
  }
}

class _AcademicRecordsCard extends StatelessWidget {
  const _AcademicRecordsCard({required this.records});
  final List<dynamic> records;

  @override
  Widget build(BuildContext context) {
    return SheetCard(
      radius: 18,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
      child: records.isEmpty
          ? const Padding(
              padding: EdgeInsets.symmetric(vertical: 14),
              child: Text(
                'No academic records synced yet.',
                style: TextStyle(fontSize: 13.5, color: AppColors.inkMuted),
              ),
            )
          : Column(
              children: [
                for (var i = 0; i < records.length; i++)
                  KvRow(
                    '${(records[i] as Map)['examName']} (${(records[i] as Map)['semester']})',
                    '${(records[i] as Map)['percentage'] ?? '—'}% · ${(records[i] as Map)['resultStatus']}',
                    isLast: i == records.length - 1,
                  ),
              ],
            ),
    );
  }
}

class _ErpDocumentsCard extends StatelessWidget {
  const _ErpDocumentsCard({required this.documents, required this.statusColor});

  final List<dynamic> documents;
  final Color Function(String) statusColor;

  @override
  Widget build(BuildContext context) {
    return SheetCard(
      radius: 18,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 4),
      child: documents.isEmpty
          ? const Padding(
              padding: EdgeInsets.symmetric(vertical: 14),
              child: Text(
                'No college documents on file.',
                style: TextStyle(fontSize: 13.5, color: AppColors.inkMuted),
              ),
            )
          : Column(
              children: [
                for (var i = 0; i < documents.length; i++)
                  KvRow(
                    '${(documents[i] as Map)['title']}',
                    titleStatus(
                      '${(documents[i] as Map)['verificationStatus']}',
                    ),
                    valueColor: statusColor(
                      '${(documents[i] as Map)['verificationStatus']}',
                    ),
                    leadingIcon: (documents[i] as Map)['locked'] == true
                        ? Icons.lock_outline_rounded
                        : null,
                    isLast: i == documents.length - 1,
                  ),
              ],
            ),
    );
  }
}
