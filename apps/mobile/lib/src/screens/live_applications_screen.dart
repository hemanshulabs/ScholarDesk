import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

import '../format.dart';
import '../theme.dart';
import '../widgets.dart';

class LiveApplicationsScreen extends StatefulWidget {
  const LiveApplicationsScreen({
    super.key,
    required this.apiBaseUrl,
    required this.accessToken,
    required this.onOpenSchemes,
    required this.onOpenDocuments,
    this.onRefreshToken,
    this.onSignOut,
  });

  final String apiBaseUrl;
  final String accessToken;
  final VoidCallback onOpenSchemes;
  final VoidCallback onOpenDocuments;
  final Future<String?> Function()? onRefreshToken;
  final VoidCallback? onSignOut;

  @override
  State<LiveApplicationsScreen> createState() => _LiveApplicationsScreenState();
}

class _LiveApplicationsScreenState extends State<LiveApplicationsScreen> {
  bool _loading = true;
  bool _unlinked = false;
  String? _error;
  List<Map<String, dynamic>> _apps = const [];
  List<Map<String, dynamic>> _historyYears = const [];
  String _mode = 'current';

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
      final appReq = http.Request(
        'GET',
        Uri.parse(widget.apiBaseUrl).resolve('/api/student/applications'),
      )
        ..followRedirects = false
        ..headers['Authorization'] = 'Bearer $token';
      final histReq = http.Request(
        'GET',
        Uri.parse(widget.apiBaseUrl).resolve('/api/student/history'),
      )
        ..followRedirects = false
        ..headers['Authorization'] = 'Bearer $token';
      final responses = await Future.wait([
        client
            .send(appReq)
            .then(http.Response.fromStream)
            .timeout(const Duration(seconds: 8)),
        client
            .send(histReq)
            .then(http.Response.fromStream)
            .timeout(const Duration(seconds: 8)),
      ]);
      final response = responses[0];
      final histRes = responses[1];
      if (!mounted) return;
      if (response.statusCode == 404) {
        setState(() {
          _unlinked = true;
          _loading = false;
        });
        return;
      }
      if (response.statusCode == 401 || histRes.statusCode == 401) {
        if (allowRefresh && widget.onRefreshToken != null) {
          final next = await widget.onRefreshToken!();
          if (next != null && mounted) {
            await _load(allowRefresh: false, overrideToken: next);
            return;
          }
        }
        widget.onSignOut?.call();
        return;
      }
      if (response.statusCode != 200) {
        setState(() {
          _error = 'Could not load applications (HTTP ${response.statusCode}).';
          _loading = false;
        });
        return;
      }
      final body = jsonDecode(response.body) as Map<String, dynamic>;
      final histYears = histRes.statusCode == 200
          ? (((jsonDecode(histRes.body) as Map<String, dynamic>)['academicYears']
                      as List<dynamic>?) ??
                  const [])
              .cast<Map<String, dynamic>>()
          : const <Map<String, dynamic>>[];
      setState(() {
        _apps = ((body['applications'] as List<dynamic>?) ?? const [])
            .cast<Map<String, dynamic>>();
        _historyYears = histYears;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Network error loading applications.';
        _loading = false;
      });
    } finally {
      client.close();
    }
  }

  Color _statusColor(String status) {
    return switch (status) {
      'approved' || 'verified' => AppColors.success,
      'rejected' => AppColors.danger,
      'returned_for_correction' => AppColors.warning,
      'pending' || 'under_verification' => AppColors.primary,
      _ => AppColors.inkMuted,
    };
  }

  (double, int) _progressFor(String status) {
    return switch (status) {
      'draft' => (0.06, 0),
      'pending' => (0.2, 0),
      'under_verification' => (0.44, 1),
      'returned_for_correction' => (0.36, 1),
      'rejected' => (0.36, 1),
      'verified' => (0.72, 2),
      'approved' => (1.0, 3),
      _ => (0.12, 0),
    };
  }

  Future<void> _openApplication(String code,
      {bool allowRefresh = true, String? overrideToken}) async {
    final client = http.Client();
    Map<String, dynamic>? detail;
    try {
      final token = overrideToken ?? widget.accessToken;
      final request = http.Request(
        'GET',
        Uri.parse(widget.apiBaseUrl).resolve('/api/student/applications/$code'),
      )
        ..followRedirects = false
        ..headers['Authorization'] = 'Bearer $token';
      final response = await client
          .send(request)
          .then(http.Response.fromStream)
          .timeout(const Duration(seconds: 8));
      if (response.statusCode == 401) {
        if (allowRefresh && widget.onRefreshToken != null) {
          final next = await widget.onRefreshToken!();
          if (next != null && mounted) {
            await _openApplication(code,
                allowRefresh: false, overrideToken: next);
            return;
          }
        }
        widget.onSignOut?.call();
        return;
      }
      if (response.statusCode == 200) {
        detail = (jsonDecode(response.body)
            as Map<String, dynamic>)['application'] as Map<String, dynamic>?;
      }
    } finally {
      client.close();
    }
    if (!mounted || detail == null) return;

    final noteController = TextEditingController(
      text: detail['studentNote'] as String? ?? '',
    );
    var submitting = false;
    String? sheetError;

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          final app = detail!;
          final status = '${app['status']}';
          final canSubmit =
              status == 'draft' || status == 'returned_for_correction';
          final history = ((app['history'] as List<dynamic>?) ?? const [])
              .cast<Map<String, dynamic>>();
          final missing = ((app['missingDocCodes'] as List<dynamic>?) ?? const [])
              .cast<String>();
          final (fill, step) = _progressFor(status);

          Future<void> submitNow(
              {bool allowRefresh = true, String? overrideToken}) async {
            setSheetState(() {
              submitting = true;
              sheetError = null;
            });
            final c = http.Client();
            try {
              final token = overrideToken ?? widget.accessToken;
              final res = await c
                  .post(
                    Uri.parse(widget.apiBaseUrl)
                        .resolve('/api/student/applications/$code/submit'),
                    headers: {
                      'Authorization': 'Bearer $token',
                      'Content-Type': 'application/json',
                    },
                    body: jsonEncode(
                        {'studentNote': noteController.text.trim()}),
                  )
                  .timeout(const Duration(seconds: 10));
              if (res.statusCode == 401) {
                if (allowRefresh && widget.onRefreshToken != null) {
                  final next = await widget.onRefreshToken!();
                  if (next != null) {
                    await submitNow(allowRefresh: false, overrideToken: next);
                    return;
                  }
                }
                if (ctx.mounted) Navigator.of(ctx).pop();
                widget.onSignOut?.call();
                return;
              }
              final body = jsonDecode(res.body) as Map<String, dynamic>;
              if (res.statusCode != 200) {
                setSheetState(() {
                  sheetError =
                      '${body['error'] ?? 'Could not submit application.'}';
                  submitting = false;
                });
                return;
              }
              if (ctx.mounted) Navigator.of(ctx).pop();
              await _load();
            } catch (_) {
              setSheetState(() {
                sheetError = 'Network error submitting application.';
                submitting = false;
              });
            } finally {
              c.close();
            }
          }

          return SheetDrawerScaffold(
            avoidKeyboard: canSubmit,
            eyebrow: Row(
              children: [
                StatusBadge(
                  label: titleStatus(status),
                  color: _statusColor(status),
                ),
                const SizedBox(width: 10),
                Text(
                  '${app['applicationCode']}',
                  style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: AppColors.inkMuted,
                  ),
                ),
              ],
            ),
            title: '${app['schemeName']}',
            subtitle: 'A.Y. ${app['academicYear']}',
            body: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Container(
                  padding: const EdgeInsets.fromLTRB(14, 16, 14, 12),
                  decoration: BoxDecoration(
                    color: AppColors.inset,
                    borderRadius: BorderRadius.circular(14),
                  ),
                  child: StepProgressTrack(
                    labels: const ['Submitted', 'Review', 'Verified', 'Approved'],
                    fillFraction: fill,
                    activeStep: step,
                    activeColor: _statusColor(status),
                  ),
                ),
                if (app['rejectionReason'] != null) ...[
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 10,
                    ),
                    decoration: BoxDecoration(
                      color: AppColors.dangerSoft,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Text(
                      'Rejection reason: ${app['rejectionReason']}',
                      style: const TextStyle(
                        fontSize: 12.5,
                        color: AppColors.danger,
                      ),
                    ),
                  ),
                ] else if (app['latestRemark'] != null) ...[
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 10,
                    ),
                    decoration: BoxDecoration(
                      color: AppColors.warningSoft,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Text(
                      'Staff remark: ${app['latestRemark']}',
                      style: const TextStyle(
                        fontSize: 12.5,
                        color: AppColors.warning,
                      ),
                    ),
                  ),
                ],
                if (missing.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 10,
                    ),
                    decoration: BoxDecoration(
                      color: AppColors.inset,
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          child: Text(
                            'Missing: ${missing.join(', ')}',
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 12,
                              color: AppColors.danger,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        TextButton(
                          style: TextButton.styleFrom(
                            visualDensity: VisualDensity.compact,
                            padding: const EdgeInsets.symmetric(horizontal: 8),
                          ),
                          onPressed: () {
                            Navigator.of(ctx).pop();
                            widget.onOpenDocuments();
                          },
                          child: const Text(
                            'Open docs',
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                              color: AppColors.primary,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
                if (canSubmit) ...[
                  const SizedBox(height: 12),
                  TextField(
                    controller: noteController,
                    maxLines: 2,
                    decoration: const InputDecoration(
                      labelText: 'Note or correction response',
                    ),
                  ),
                  if (sheetError != null) ...[
                    const SizedBox(height: 8),
                    Text(
                      sheetError!,
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppColors.danger,
                      ),
                    ),
                  ],
                ],
                if (history.isNotEmpty) ...[
                  const SizedBox(height: 16),
                  const Text(
                    'Activity',
                    style: TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w700,
                      color: AppColors.inkMuted,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 2),
                    decoration: BoxDecoration(
                      color: AppColors.inset,
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: Column(
                      children: [
                        for (var i = 0; i < history.length; i++)
                          Container(
                            padding: const EdgeInsets.symmetric(vertical: 10),
                            decoration: BoxDecoration(
                              border: i == history.length - 1
                                  ? null
                                  : const Border(
                                      bottom: BorderSide(color: AppColors.divider),
                                    ),
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    Expanded(
                                      child: Text(
                                        '${history[i]['fromStatus'] != null ? '${titleStatus('${history[i]['fromStatus']}')} → ' : ''}${titleStatus('${history[i]['toStatus']}')}',
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(
                                          fontSize: 12.5,
                                          fontWeight: FontWeight.w600,
                                          color: AppColors.ink,
                                        ),
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    Text(
                                      (() {
                                        final ts = '${history[i]['createdAt'] ?? ''}';
                                        return ts.length >= 16
                                            ? ts.substring(5, 16).replaceAll('T', ' ')
                                            : ts;
                                      })(),
                                      style: const TextStyle(
                                        fontSize: 11,
                                        color: AppColors.inkMuted,
                                      ),
                                    ),
                                  ],
                                ),
                                if (history[i]['remarks'] != null) ...[
                                  const SizedBox(height: 3),
                                  Text(
                                    '${history[i]['remarks']}',
                                    style: const TextStyle(
                                      fontSize: 12,
                                      color: AppColors.inkSecondary,
                                    ),
                                  ),
                                ],
                              ],
                            ),
                          ),
                      ],
                    ),
                  ),
                ],
              ],
            ),
            footer: canSubmit
                ? Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      if (missing.isNotEmpty) ...[
                        const Text(
                          'Upload all required documents to submit.',
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            fontSize: 12,
                            color: AppColors.warning,
                          ),
                        ),
                        const SizedBox(height: 8),
                      ],
                      if (missing.isNotEmpty)
                        Row(
                          children: [
                            Expanded(
                              child: LoadingOutlinedButton(
                                label: status == 'returned_for_correction'
                                    ? 'Resubmit'
                                    : 'Submit',
                                loading: submitting,
                                onPressed: null,
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: LoadingButton(
                                label: 'Upload docs',
                                onPressed: () {
                                  Navigator.of(ctx).pop();
                                  widget.onOpenDocuments();
                                },
                              ),
                            ),
                          ],
                        )
                      else
                        LoadingButton(
                          label: status == 'returned_for_correction'
                              ? 'Resubmit application'
                              : 'Submit application',
                          loading: submitting,
                          onPressed: submitNow,
                        ),
                    ],
                  )
                : LoadingOutlinedButton(
                    label: 'Close',
                    onPressed: () => Navigator.of(ctx).pop(),
                  ),
          );
        },
      ),
    );
    noteController.dispose();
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
        title: 'Could not load applications',
        message: _error!,
        actionLabel: 'Retry',
        onAction: _load,
      );
    }
    if (_unlinked) {
      return StateNoticeCard(
        icon: Icons.link_off_outlined,
        color: AppColors.warning,
        title: 'Student profile pending',
        message:
            'Complete your profile on Home before applying.',
        actionLabel: 'Check again',
        onAction: _load,
      );
    }

    return SafeArea(
      child: RefreshIndicator(
        color: AppColors.primary,
        onRefresh: _load,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 18, 20, 28),
          children: [
            const ScreenHeader(title: 'Status'),
            const SizedBox(height: 18),

            // Calm 2-option segmented switch
            Container(
              padding: const EdgeInsets.all(4),
              decoration: BoxDecoration(
                color: AppColors.track,
                borderRadius: BorderRadius.circular(999),
              ),
              child: Row(
                children: [
                  _SegmentTab(
                    label: 'Current (${_apps.length})',
                    selected: _mode == 'current',
                    onTap: () => setState(() => _mode = 'current'),
                  ),
                  _SegmentTab(
                    label: 'History (${_historyYears.length})',
                    selected: _mode == 'history',
                    onTap: () => setState(() => _mode = 'history'),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 18),

            if (_mode == 'history')
              if (_historyYears.isEmpty)
                const SheetCard(
                  padding: EdgeInsets.all(24),
                  child: Text(
                    'No previous academic-year scholarship records or income certificates found.',
                    textAlign: TextAlign.center,
                    style: TextStyle(fontSize: 14, color: AppColors.inkMuted),
                  ),
                )
              else
                Column(
                  children: [
                    for (final yr in _historyYears) ...[
                      SheetCard(
                        padding: const EdgeInsets.all(20),
                        margin: const EdgeInsets.only(bottom: 14),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              'A.Y. ${yr['academicYear']}',
                              style: const TextStyle(
                                fontSize: 16,
                                fontWeight: FontWeight.w700,
                                color: AppColors.primary,
                              ),
                            ),
                            const SizedBox(height: 10),
                            for (final app in ((yr['applications']
                                        as List<dynamic>?) ??
                                    const [])
                                .cast<Map<String, dynamic>>())
                              Padding(
                                padding: const EdgeInsets.only(bottom: 8),
                                child: Row(
                                  children: [
                                    Expanded(
                                      child: Text(
                                        '${app['schemeName']}',
                                        style: const TextStyle(
                                          fontSize: 14,
                                          fontWeight: FontWeight.w600,
                                          color: AppColors.ink,
                                        ),
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    StatusBadge(
                                      label: titleStatus('${app['status']}'),
                                      color: _statusColor('${app['status']}'),
                                    ),
                                  ],
                                ),
                              ),
                            for (final ic in ((yr['incomeCertificates']
                                        as List<dynamic>?) ??
                                    const [])
                                .cast<Map<String, dynamic>>())
                              Padding(
                                padding: const EdgeInsets.only(top: 6),
                                child: Container(
                                  width: double.infinity,
                                  padding: const EdgeInsets.all(12),
                                  decoration: BoxDecoration(
                                    color: AppColors.inset,
                                    borderRadius: BorderRadius.circular(12),
                                  ),
                                  child: Text(
                                    'Income cert: ${ic['certificateNumber'] ?? 'Uploaded'} · ${titleStatus('${ic['verificationStatus']}')}${ic['validUntil'] != null ? ' (valid till ${ic['validUntil']})' : ''}',
                                    style: const TextStyle(
                                      fontSize: 12.5,
                                      color: AppColors.inkSecondary,
                                    ),
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ),
                    ],
                  ],
                )
            else if (_apps.isEmpty)
              SheetCard(
                padding: const EdgeInsets.all(24),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Align(
                      alignment: Alignment.centerLeft,
                      child: TonalIconTile(
                        icon: Icons.assignment_outlined,
                        backgroundColor: AppColors.inset,
                        iconColor: AppColors.inkSecondary,
                        size: 54,
                        iconSize: 26,
                        radius: 16,
                      ),
                    ),
                    const SizedBox(height: 16),
                    const Text(
                      'No applications yet',
                      style: TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.w700,
                        letterSpacing: -0.4,
                        color: AppColors.ink,
                      ),
                    ),
                    const SizedBox(height: 6),
                    const Text(
                      'Choose an eligible scheme from Schemes to save a draft or submit your application.',
                      style: TextStyle(
                        fontSize: 14,
                        height: 1.45,
                        color: AppColors.inkSecondary,
                      ),
                    ),
                    const SizedBox(height: 22),
                    LoadingButton(
                      label: 'Browse schemes',
                      onPressed: widget.onOpenSchemes,
                    ),
                  ],
                ),
              )
            else
              for (final app in _apps) ...[
                Builder(
                  builder: (_) {
                    final status = '${app['status']}';
                    final (fill, step) = _progressFor(status);
                    return SheetCard(
                      padding: const EdgeInsets.all(20),
                      margin: const EdgeInsets.only(bottom: 14),
                      onTap: () => _openApplication('${app['applicationCode']}'),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              StatusBadge(
                                label: titleStatus(status),
                                color: _statusColor(status),
                              ),
                              Text(
                                '${app['applicationCode']}',
                                style: const TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w500,
                                  color: AppColors.inkMuted,
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 10),
                          Text(
                            '${app['schemeName']}',
                            style: const TextStyle(
                              fontSize: 17.5,
                              fontWeight: FontWeight.w700,
                              letterSpacing: -0.3,
                              height: 1.25,
                              color: AppColors.ink,
                            ),
                          ),
                          const SizedBox(height: 3),
                          Text(
                            'A.Y. ${app['academicYear']}',
                            style: const TextStyle(
                              fontSize: 13,
                              color: AppColors.inkMuted,
                            ),
                          ),
                          const SizedBox(height: 18),
                          StepProgressTrack(
                            labels: const [
                              'Submitted',
                              'Review',
                              'Verified',
                              'Approved'
                            ],
                            fillFraction: fill,
                            activeStep: step,
                            activeColor: _statusColor(status),
                          ),
                          if ((app['rejectionReason'] ?? app['latestRemark']) != null) ...[
                            const SizedBox(height: 14),
                            Container(
                              width: double.infinity,
                              padding: const EdgeInsets.symmetric(
                                horizontal: 12,
                                vertical: 10,
                              ),
                              decoration: BoxDecoration(
                                color: status == 'rejected'
                                    ? AppColors.dangerSoft
                                    : AppColors.warningSoft,
                                borderRadius: BorderRadius.circular(12),
                              ),
                              child: Text(
                                '${app['rejectionReason'] ?? app['latestRemark']}',
                                style: TextStyle(
                                  fontSize: 12.5,
                                  color: status == 'rejected'
                                      ? AppColors.danger
                                      : AppColors.warning,
                                ),
                              ),
                            ),
                          ],
                        ],
                      ),
                    );
                  },
                ),
              ],
          ],
        ),
      ),
    );
  }
}

class _SegmentTab extends StatelessWidget {
  const _SegmentTab({
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Material(
        color: selected ? AppColors.surface : Colors.transparent,
        shape: const StadiumBorder(),
        elevation: selected ? 1 : 0,
        shadowColor: const Color(0x1215241E),
        child: InkWell(
          onTap: onTap,
          customBorder: const StadiumBorder(),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 10),
            child: Text(
              label,
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 13.5,
                fontWeight: FontWeight.w600,
                color: selected ? AppColors.ink : AppColors.inkMuted,
              ),
            ),
          ),
        ),
      ),
    );
  }
}
