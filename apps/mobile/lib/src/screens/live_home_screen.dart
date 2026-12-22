import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

import '../theme.dart';
import '../widgets.dart';
import '../student_summary.dart';

class _CompleteProfile extends StatefulWidget {
  const _CompleteProfile({
    required this.candidate,
    required this.token,
    required this.origin,
    required this.reload,
    this.onRefreshToken,
  });

  final Map<String, dynamic> candidate;
  final String token;
  final String origin;
  final VoidCallback reload;
  final Future<String?> Function()? onRefreshToken;

  @override
  State<_CompleteProfile> createState() => _CompleteProfileState();
}

class _CompleteProfileState extends State<_CompleteProfile> {
  final _income = TextEditingController();
  bool _busy = false;
  String? _message;

  @override
  void dispose() {
    _income.dispose();
    super.dispose();
  }

  Future<void> _submit({bool allowRefresh = true, String? overrideToken}) async {
    final cleaned = _income.text.trim().replaceAll(',', '').replaceAll(' ', '');
    final income = int.tryParse(cleaned);
    if (income == null || income < 0 || income > 2147483647) {
      setState(() => _message = 'Enter annual income in whole rupees.');
      return;
    }
    setState(() {
      _busy = true;
      _message = null;
    });
    final client = http.Client();
    try {
      final token = overrideToken ?? widget.token;
      final request =
          http.Request(
              'POST',
              Uri.parse(widget.origin).resolve('/api/student/cap'),
            )
            ..followRedirects = false
            ..headers['Authorization'] = 'Bearer $token'
            ..headers['Content-Type'] = 'application/json'
            ..body = jsonEncode({'income': income});
      final response = await client
          .send(request)
          .then(http.Response.fromStream)
          .timeout(const Duration(seconds: 12));
      if (!mounted) return;
      if (response.statusCode == 401 && allowRefresh && widget.onRefreshToken != null) {
        final next = await widget.onRefreshToken!();
        if (next != null && mounted) {
          await _submit(allowRefresh: false, overrideToken: next);
          return;
        }
      }
      if (response.statusCode == 200 || response.statusCode == 401) {
        widget.reload();
      } else {
        String errorText =
            'Could not complete the profile. Check the link with the scholarship office.';
        try {
          final parsed = jsonDecode(response.body) as Map<String, dynamic>;
          if (parsed['error'] is String && (parsed['error'] as String).isNotEmpty) {
            errorText = parsed['error'] as String;
          }
        } catch (_) {}
        setState(() => _message = errorText);
      }
    } catch (_) {
      if (mounted) {
        setState(() => _message = 'Check your connection and retry.');
      }
    } finally {
      client.close();
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final candidate = widget.candidate;
    return SafeArea(
      child: ListView(
        padding: const EdgeInsets.all(22),
        children: [
          Text(
            'Complete your profile',
            style: Theme.of(context).textTheme.headlineSmall,
          ),
          const SizedBox(height: 20),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(18),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    '${candidate['full_name'] ?? 'Student'}',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  Text('Application ID · ${candidate['application_id'] ?? ''}'),
                  Text('${candidate['email'] ?? ''}'),
                  const SizedBox(height: 16),
                  const Text(
                    'If these details are incorrect, contact the scholarship office before continuing.',
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 18),
          TextField(
            controller: _income,
            enabled: !_busy,
            keyboardType: TextInputType.number,
            decoration: const InputDecoration(
              labelText: 'Annual family income',
              prefixText: '₹ ',
              border: OutlineInputBorder(),
            ),
          ),
          if (_message != null)
            Text(_message!, style: const TextStyle(color: AppColors.danger)),
          const SizedBox(height: 16),
          FilledButton(
            onPressed: _busy ? null : _submit,
            child: Text(_busy ? 'Saving…' : 'Save profile'),
          ),
          TextButton(
            onPressed: _busy ? null : widget.reload,
            child: const Text('Check again'),
          ),
        ],
      ),
    );
  }
}

class LiveHomeScreen extends StatefulWidget {
  const LiveHomeScreen({
    super.key,
    required this.apiBaseUrl,
    required this.accessToken,
    required this.onOpenSchemes,
    required this.onOpenStatus,
    required this.onOpenDocuments,
    required this.onOpenProfile,
    required this.onSignOut,
    this.onRefreshToken,
  });

  final String apiBaseUrl;
  final String accessToken;
  final VoidCallback onOpenSchemes;
  final VoidCallback onOpenStatus;
  final VoidCallback onOpenDocuments;
  final VoidCallback onOpenProfile;
  final VoidCallback onSignOut;
  final Future<String?> Function()? onRefreshToken;

  @override
  State<LiveHomeScreen> createState() => _LiveHomeScreenState();
}

class _LiveHomeScreenState extends State<LiveHomeScreen> {
  bool _loading = true;
  bool _unlinked = false;
  Map<String, dynamic>? _candidate;
  String? _error;
  Map<String, dynamic>? _profile;
  Map<String, dynamic>? _eligibility;
  Map<String, dynamic>? _checklist;
  List<Map<String, dynamic>> _applications = const [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<http.Response> _get(http.Client client, String path, String token) {
    final request =
        http.Request('GET', Uri.parse(widget.apiBaseUrl).resolve(path))
          ..followRedirects = false
          ..headers['Authorization'] = 'Bearer $token';
    return client
        .send(request)
        .then(http.Response.fromStream)
        .timeout(const Duration(seconds: 8));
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
      final results = await Future.wait([
        _get(client, '/api/student/profile', token),
        _get(client, '/api/student/eligibility', token),
        _get(client, '/api/student/documents/checklist', token),
        _get(client, '/api/student/applications', token),
      ]);
      if (!mounted) return;

      if (results.any((r) => r.statusCode == 401)) {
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

      if (results[0].statusCode == 404) {
        setState(() {
          _candidate =
              jsonDecode(results[0].body)['candidate'] as Map<String, dynamic>?;
          _unlinked = true;
          _loading = false;
        });
        return;
      }

      final coreFailed = results.firstWhere(
        (r) => r.statusCode != 200,
        orElse: () => results[0],
      );
      if (coreFailed.statusCode != 200) {
        setState(() {
          _error = 'Could not load dashboard (HTTP ${coreFailed.statusCode}).';
          _loading = false;
        });
        return;
      }

      final profBody = jsonDecode(results[0].body) as Map<String, dynamic>;
      final eligBody = jsonDecode(results[1].body) as Map<String, dynamic>;
      final checkBody = jsonDecode(results[2].body) as Map<String, dynamic>;
      final apps =
          ((jsonDecode(results[3].body)['applications'] as List?) ?? [])
              .cast<Map<String, dynamic>>();

      setState(() {
        _profile = profBody['profile'] as Map<String, dynamic>?;
        _eligibility = eligBody;
        _checklist = checkBody;
        _applications = apps;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Network error while loading your dashboard.';
        _loading = false;
      });
    } finally {
      client.close();
    }
  }

  String _firstName(String fullName) {
    final trimmed = fullName.trim();
    if (trimmed.isEmpty) return 'Student';
    return trimmed.split(RegExp(r'\s+')).first;
  }

  _TrackState _trackFor(Map<String, dynamic>? app) {
    if (app == null) {
      return const _TrackState(
        headline: 'Track your application progress',
        subtitle: 'Submit an eligible scheme to start.',
        fill: 0.0,
        activeStep: -1,
        color: AppColors.primary,
        icon: Icons.assignment_outlined,
        iconBg: AppColors.inset,
        iconColor: AppColors.inkSecondary,
      );
    }
    final status = '${app['status'] ?? 'pending'}';
    final scheme = '${app['schemeName'] ?? 'Scholarship application'}';
    return switch (status) {
      'draft' => _TrackState(
        headline: 'Your draft is ready to submit',
        subtitle: scheme,
        fill: 0.06,
        activeStep: 0,
        color: AppColors.inkSecondary,
        icon: Icons.edit_note_rounded,
        iconBg: AppColors.inset,
        iconColor: AppColors.inkSecondary,
      ),
      'pending' => _TrackState(
        headline: 'Your application has been submitted',
        subtitle: scheme,
        fill: 0.2,
        activeStep: 0,
        color: AppColors.primary,
        icon: Icons.schedule_rounded,
        iconBg: AppColors.accentSoft,
        iconColor: AppColors.primary,
      ),
      'under_verification' => _TrackState(
        headline: 'Staff is reviewing your application',
        subtitle: scheme,
        fill: 0.44,
        activeStep: 1,
        color: AppColors.primary,
        icon: Icons.fact_check_outlined,
        iconBg: AppColors.accentSoft,
        iconColor: AppColors.primary,
      ),
      'verified' => _TrackState(
        headline: 'Application verified by staff',
        subtitle: scheme,
        fill: 0.72,
        activeStep: 2,
        color: AppColors.success,
        icon: Icons.verified_outlined,
        iconBg: AppColors.successSoft,
        iconColor: AppColors.success,
      ),
      'approved' => _TrackState(
        headline: 'Your scholarship is approved',
        subtitle: scheme,
        fill: 1.0,
        activeStep: 3,
        color: AppColors.success,
        icon: Icons.workspace_premium_outlined,
        iconBg: AppColors.successSoft,
        iconColor: AppColors.success,
      ),
      'returned_for_correction' => _TrackState(
        headline: 'Corrections requested by staff',
        subtitle: scheme,
        fill: 0.36,
        activeStep: 1,
        color: AppColors.warning,
        icon: Icons.reply_rounded,
        iconBg: AppColors.warningSoft,
        iconColor: AppColors.warning,
      ),
      'rejected' => _TrackState(
        headline: 'Application was not approved',
        subtitle: scheme,
        fill: 0.36,
        activeStep: 1,
        color: AppColors.danger,
        icon: Icons.cancel_outlined,
        iconBg: AppColors.dangerSoft,
        iconColor: AppColors.danger,
      ),
      _ => _TrackState(
        headline: 'Application status updated',
        subtitle: scheme,
        fill: 0.2,
        activeStep: 0,
        color: AppColors.primary,
        icon: Icons.assignment_outlined,
        iconBg: AppColors.accentSoft,
        iconColor: AppColors.primary,
      ),
    };
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Center(
        child: CircularProgressIndicator(color: AppColors.primary),
      );
    }
    if (_error != null) {
      return StateNoticeCard(
        icon: Icons.error_outline,
        color: AppColors.danger,
        title: 'Could not load home',
        message: _error!,
        actionLabel: 'Retry',
        onAction: _load,
      );
    }
    if (_unlinked && _candidate != null) {
      return _CompleteProfile(
        candidate: _candidate!,
        token: widget.accessToken,
        origin: widget.apiBaseUrl,
        reload: _load,
        onRefreshToken: widget.onRefreshToken,
      );
    }
    if (_unlinked || _profile == null) {
      return StateNoticeCard(
        icon: Icons.badge_outlined,
        color: AppColors.warning,
        title: 'Student profile pending',
        message:
            'Ask the scholarship office to link your CAP Application ID to your sign-in email, then check again.',
        actionLabel: 'Check again',
        onAction: _load,
      );
    }

    final profile = _profile!;
    final eligSummary =
        (_eligibility?['summary'] as Map<String, dynamic>?) ?? const {};
    final checkSummary =
        (_checklist?['summary'] as Map<String, dynamic>?) ?? const {};
    final docs = ((_checklist?['documents'] as List<dynamic>?) ?? const [])
        .cast<Map<String, dynamic>>();

    final eligibleCount = (eligSummary['eligible'] as num?)?.toInt() ?? 0;
    final conditionalCount = (eligSummary['conditional'] as num?)?.toInt() ?? 0;
    final docsReady = (checkSummary['mandatoryReady'] as num?)?.toInt() ?? 0;
    final docsTotal = (checkSummary['mandatoryTotal'] as num?)?.toInt() ?? 0;

    final attentionDocs = docs
        .where(
          (d) =>
              d['mandatory'] == true &&
              d['locked'] != true &&
              const [
                'missing',
                'expired',
                'returned',
                'invalid',
                'rejected',
              ].contains(d['status']),
        )
        .toList();
    final current =
        _applications
            .where((a) => a['status'] == 'returned_for_correction')
            .firstOrNull ??
        _applications.firstOrNull;
    final track = _trackFor(current);
    final correction = current?['status'] == 'returned_for_correction';
    final draft = current?['status'] == 'draft';
    final needsFiles = attentionDocs.isNotEmpty;
    final (title, detail, button, icon, open) = correction
        ? (
            'Review corrections',
            track.subtitle,
            'Open application',
            Icons.edit_note,
            widget.onOpenStatus,
          )
        : needsFiles
        ? (
            'Complete your documents',
            attentionDocs.map((d) => d['title']).take(2).join(' · ') +
                (attentionDocs.length > 2
                    ? ' and ${attentionDocs.length - 2} more'
                    : ''),
            'Open documents',
            Icons.folder_open_rounded,
            widget.onOpenDocuments,
          )
        : draft
        ? (
            'Continue your draft',
            track.subtitle,
            'Review draft',
            Icons.edit_note,
            widget.onOpenStatus,
          )
        : current != null
        ? (
            'Check your application',
            track.headline,
            'View status',
            Icons.fact_check_outlined,
            widget.onOpenStatus,
          )
        : (
            'Explore scholarships',
            'Compare benefits and check the requirements for each scheme.',
            'View schemes',
            Icons.school_outlined,
            widget.onOpenSchemes,
          );
    return SafeArea(
      child: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(18, 18, 18, 28),
          children: [
            ScreenHeader(
              title: 'Hello, ${_firstName(profile['fullName'] ?? '')}',
              subtitle: 'Academic year ${profile['academicYear']}',
              trailing: CircleIconButton(
                icon: Icons.person_outline_rounded,
                tooltip: 'Profile',
                onTap: widget.onOpenProfile,
              ),
            ),
            const SizedBox(height: 18),
            StudentSummary(
              label: correction ? 'Action required' : 'Next step',
              title: title,
              detail: detail,
              symbol: Icon(icon),
              footer: Align(
                alignment: Alignment.centerLeft,
                child: FilledButton.icon(
                  style: FilledButton.styleFrom(
                    backgroundColor: Colors.white,
                    foregroundColor: AppColors.primary,
                  ),
                  onPressed: open,
                  label: Text(button),
                  icon: const Icon(Icons.arrow_forward_rounded, size: 18),
                  iconAlignment: IconAlignment.end,
                ),
              ),
            ),
            const StudentSection('Overview'),
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: _metric(
                    'Documents',
                    '$docsReady / $docsTotal',
                    'Required files ready',
                    Icons.folder_outlined,
                    widget.onOpenDocuments,
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: _metric(
                    'Schemes',
                    '$eligibleCount eligible',
                    '$conditionalCount conditional',
                    Icons.school_outlined,
                    widget.onOpenSchemes,
                  ),
                ),
              ],
            ),
            StudentSection(
              'Application',
              action: 'View all',
              onTap: widget.onOpenStatus,
            ),
            SheetCard(
              onTap: current == null
                  ? widget.onOpenSchemes
                  : widget.onOpenStatus,
              child: Column(
                children: [
                  Row(
                    children: [
                      TonalIconTile(
                        icon: track.icon,
                        iconColor: track.iconColor,
                        backgroundColor: track.iconBg,
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              draft ? 'Draft saved' : track.headline,
                              style: const TextStyle(
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                            const SizedBox(height: 5),
                            Text(
                              track.subtitle,
                              style: const TextStyle(
                                fontSize: 13,
                                color: AppColors.inkSecondary,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  if (current != null &&
                      !draft &&
                      !correction &&
                      current['status'] != 'rejected') ...[
                    const SizedBox(height: 18),
                    StepProgressTrack(
                      labels: const [
                        'Submitted',
                        'Review',
                        'Verified',
                        'Approved',
                      ],
                      fillFraction: track.fill,
                      activeStep: track.activeStep,
                      activeColor: track.color,
                    ),
                  ],
                ],
              ),
            ),
            const SizedBox(height: 14),
            SheetCard(
              onTap: widget.onOpenProfile,
              padding: EdgeInsets.zero,
              child: const ListTile(
                leading: Icon(Icons.badge_outlined),
                title: Text('My profile'),
                subtitle: Text('Admission and contact details'),
                trailing: Icon(Icons.chevron_right),
              ),
            ),
          ],
        ),
      ),
    );
  }

  Widget _metric(
    String title,
    String count,
    String detail,
    IconData icon,
    VoidCallback open,
  ) => SheetCard(
    onTap: open,
    padding: const EdgeInsets.all(14),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Row(
          children: [
            Icon(icon, color: AppColors.primary),
            const Spacer(),
            const Icon(
              Icons.arrow_outward_rounded,
              size: 16,
              color: AppColors.inkMuted,
            ),
          ],
        ),
        const SizedBox(height: 12),
        Text(title, style: const TextStyle(color: AppColors.inkSecondary)),
        Text(
          count,
          style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 19),
        ),
        Text(
          detail,
          style: const TextStyle(fontSize: 12, color: AppColors.inkMuted),
        ),
      ],
    ),
  );
}

class _TrackState {
  const _TrackState({
    required this.headline,
    required this.subtitle,
    required this.fill,
    required this.activeStep,
    required this.color,
    required this.icon,
    required this.iconBg,
    required this.iconColor,
  });

  final String headline;
  final String subtitle;
  final double fill;
  final int activeStep;
  final Color color;
  final IconData icon;
  final Color iconBg;
  final Color iconColor;
}
