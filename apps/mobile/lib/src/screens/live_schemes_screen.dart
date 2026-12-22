import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;

import '../format.dart';
import '../theme.dart';
import '../widgets.dart';
import '../student_summary.dart';

class LiveSchemesScreen extends StatefulWidget {
  const LiveSchemesScreen({
    super.key,
    required this.apiBaseUrl,
    required this.accessToken,
    this.onRefreshToken,
    this.onSignOut,
    this.onOpenApplications,
    this.onOpenDocuments,
  });

  final String apiBaseUrl;
  final String accessToken;
  final Future<String?> Function()? onRefreshToken;
  final VoidCallback? onSignOut;
  final VoidCallback? onOpenApplications;
  final VoidCallback? onOpenDocuments;

  @override
  State<LiveSchemesScreen> createState() => _LiveSchemesScreenState();
}

class _LiveSchemesScreenState extends State<LiveSchemesScreen> {
  bool _loading = true;
  bool _unlinked = false;
  String? _error;
  Map<String, dynamic>? _report;
  String _filter = 'all';
  final _search = TextEditingController();
  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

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
              Uri.parse(widget.apiBaseUrl).resolve('/api/student/eligibility'),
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
        widget.onSignOut?.call();
        return;
      }
      if (response.statusCode != 200) {
        setState(() {
          _error =
              'Could not evaluate scholarship eligibility (HTTP ${response.statusCode}).';
          _loading = false;
        });
        return;
      }
      setState(() {
        _report = jsonDecode(response.body) as Map<String, dynamic>;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Network error loading eligibility.';
        _loading = false;
      });
    } finally {
      client.close();
    }
  }

  Color _outcomeColor(String outcome) {
    return switch (outcome) {
      'eligible' => AppColors.success,
      'conditional' => AppColors.warning,
      _ => AppColors.danger,
    };
  }

  String _outcomeLabel(String outcome) {
    return switch (outcome) {
      'eligible' => 'Eligible',
      'conditional' => 'Action needed',
      _ => 'Not eligible',
    };
  }

  String _shortBenefit(Map<String, dynamic> scheme) {
    final tuition = (scheme['tuitionFeePercent'] as num).toInt();
    final exam = (scheme['examFeePercent'] as num).toInt();
    final dev = (scheme['developmentFeePercent'] as num).toInt();
    final maint = (scheme['maintenanceAllowance'] as num).toInt();
    final upTo = scheme['maintenanceIsUpTo'] == true;
    final parts = <String>[];
    if (tuition > 0 && exam > 0 && dev > 0 && tuition == exam && exam == dev) {
      parts.add('$tuition% fees');
    } else if (tuition > 0 && exam > 0 && tuition == exam) {
      parts.add('$tuition% tuition & exam');
    } else {
      if (tuition > 0) parts.add('$tuition% tuition');
      if (exam > 0) parts.add('$exam% exam');
      if (dev > 0) parts.add('$dev% dev');
    }
    if (maint > 0) {
      parts.add('${upTo ? 'Up to ' : ''}${formatInr(maint)}');
    }
    return parts.isEmpty ? 'Refer to guidelines' : parts.join(' · ');
  }

  void _openDetails(Map<String, dynamic> scheme) {
    final checks = ((scheme['checks'] as List<dynamic>?) ?? const [])
        .cast<Map<String, dynamic>>();
    final missingDocs = ((scheme['missingDocuments'] as List<dynamic>?) ?? const [])
        .cast<Map<String, dynamic>>();
    final notes = scheme['notes'] as String?;
    final outcome = '${scheme['outcome']}';
    final tuition = (scheme['tuitionFeePercent'] as num).toInt();
    final exam = (scheme['examFeePercent'] as num).toInt();
    final dev = (scheme['developmentFeePercent'] as num).toInt();
    final maint = (scheme['maintenanceAllowance'] as num).toInt();
    final upTo = scheme['maintenanceIsUpTo'] == true;
    final benefits = <(String, String)>[
      if (tuition > 0) ('Tuition fee', '$tuition%'),
      if (exam > 0) ('Exam fee', '$exam%'),
      if (dev > 0) ('Development fee', '$dev%'),
      if (maint > 0) ('Maintenance', '${upTo ? 'Up to ' : ''}${formatInr(maint)}'),
    ];

    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (ctx) => SheetDrawerScaffold(
        eyebrow: Row(
          children: [
            StatusBadge(
              label: _outcomeLabel(outcome),
              color: _outcomeColor(outcome),
            ),
            const SizedBox(width: 10),
            Text(
              '${scheme['schemeCode']}',
              style: const TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: AppColors.inkMuted,
              ),
            ),
          ],
        ),
        title: '${scheme['name']}',
        subtitle: '${scheme['department']}',
        body: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              decoration: BoxDecoration(
                color: AppColors.inset,
                borderRadius: BorderRadius.circular(14),
              ),
              child: benefits.isEmpty
                  ? const Text(
                      'Refer to official scheme guidelines.',
                      style: TextStyle(fontSize: 13, color: AppColors.inkSecondary),
                    )
                  : Wrap(
                      spacing: 16,
                      runSpacing: 8,
                      children: [
                        for (final (label, value) in benefits)
                          Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Text(
                                label,
                                style: const TextStyle(
                                  fontSize: 11,
                                  color: AppColors.inkMuted,
                                ),
                              ),
                              Text(
                                value,
                                style: const TextStyle(
                                  fontSize: 14,
                                  fontWeight: FontWeight.w700,
                                  color: AppColors.primary,
                                ),
                              ),
                            ],
                          ),
                      ],
                    ),
            ),
            if (checks.isNotEmpty) ...[
              const SizedBox(height: 14),
              Row(
                children: [
                  const Expanded(
                    child: Text(
                      'Requirements',
                      style: TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w700,
                        color: AppColors.inkMuted,
                      ),
                    ),
                  ),
                  if (missingDocs.isNotEmpty && widget.onOpenDocuments != null)
                    TextButton(
                      style: TextButton.styleFrom(
                        visualDensity: VisualDensity.compact,
                        padding: const EdgeInsets.symmetric(horizontal: 8),
                      ),
                      onPressed: () {
                        Navigator.of(ctx).pop();
                        widget.onOpenDocuments!();
                      },
                      child: Text(
                        '${missingDocs.length} missing · Open docs',
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                          color: AppColors.primary,
                        ),
                      ),
                    ),
                ],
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
                    for (var i = 0; i < checks.length; i++)
                      Container(
                        padding: const EdgeInsets.symmetric(vertical: 10),
                        decoration: BoxDecoration(
                          border: i == checks.length - 1
                              ? null
                              : const Border(
                                  bottom: BorderSide(color: AppColors.divider),
                                ),
                        ),
                        child: Row(
                          children: [
                            Icon(
                              checks[i]['passed'] == true
                                  ? Icons.check_circle_rounded
                                  : Icons.error_outline_rounded,
                              size: 17,
                              color: checks[i]['passed'] == true
                                  ? AppColors.success
                                  : AppColors.danger,
                            ),
                            const SizedBox(width: 9),
                            Expanded(
                              child: Text(
                                '${checks[i]['label']}',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 13,
                                  fontWeight: FontWeight.w600,
                                  color: AppColors.ink,
                                ),
                              ),
                            ),
                            const SizedBox(width: 8),
                            Text(
                              checks[i]['passed'] == true ? 'OK' : 'Needed',
                              style: TextStyle(
                                fontSize: 11.5,
                                fontWeight: FontWeight.w600,
                                color: checks[i]['passed'] == true
                                    ? AppColors.success
                                    : AppColors.danger,
                              ),
                            ),
                          ],
                        ),
                      ),
                  ],
                ),
              ),
            ],
            if ((notes != null && notes.isNotEmpty) || scheme['referenceOnly'] == true) ...[
              const SizedBox(height: 12),
              Text(
                notes != null && notes.isNotEmpty
                    ? notes
                    : 'Provisional 2026–27 rule. Confirm with the scholarship office.',
                style: const TextStyle(
                  fontSize: 12,
                  height: 1.35,
                  color: AppColors.inkMuted,
                ),
              ),
            ],
          ],
        ),
        footer: outcome == 'not_eligible'
            ? LoadingOutlinedButton(
                label: 'Close',
                onPressed: () => Navigator.of(ctx).pop(),
              )
            : _SchemeApplyActions(
                apiBaseUrl: widget.apiBaseUrl,
                accessToken: widget.accessToken,
                schemeCode: '${scheme['schemeCode']}',
                academicYear: '${scheme['academicYear']}',
                missingDocCount: missingDocs.length,
                onOpenDocuments: widget.onOpenDocuments == null
                    ? null
                    : () {
                        Navigator.of(ctx).pop();
                        widget.onOpenDocuments!();
                      },
                onRefreshToken: widget.onRefreshToken,
                onSignOut: widget.onSignOut,
                onDone: () {
                  Navigator.of(ctx).pop();
                  widget.onOpenApplications?.call();
                },
              ),
      ),
    );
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
        title: 'Could not load schemes',
        message: _error!,
        actionLabel: 'Retry',
        onAction: _load,
      );
    }
    if (_unlinked || _report == null) {
      return StateNoticeCard(
        icon: Icons.link_off_outlined,
        color: AppColors.warning,
        title: 'No eligibility report yet',
        message: 'Open Home to complete your student profile.',
        actionLabel: 'Check again',
        onAction: _load,
      );
    }

    final summary = _report!['summary'] as Map<String, dynamic>;
    final allSchemes = (_report!['schemes'] as List<dynamic>)
        .cast<Map<String, dynamic>>();
    final query = _search.text.trim().toLowerCase();
    const filters = ['all', 'eligible', 'conditional', 'not_eligible'];
    final filtered = [
      for (final status in filters.skip(1))
        if (_filter == 'all' || status == _filter)
          ...allSchemes.where(
            (s) =>
                s['outcome'] == status &&
                ['name', 'department', 'schemeCode'].any(
                  (field) => '${s[field] ?? ''}'.toLowerCase().contains(query),
                ),
          ),
    ];
    return SafeArea(
      child: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(18, 18, 18, 28),
          children: [
            ScreenHeader(
              title: 'Schemes',
              subtitle: 'Academic year ${_report!['academicYear']}',
            ),
            const SizedBox(height: 18),
            StudentSummary(
              label: 'Your eligibility',
              title: '${summary['eligible']} of ${allSchemes.length} eligible',
              detail: (summary['conditional'] as num).toInt() == 1
                  ? '1 needs documents before submitting.'
                  : '${summary['conditional']} need documents before submitting.',
              symbol: const Icon(Icons.school_outlined),
            ),
            const SizedBox(height: 16),
            TextField(
              controller: _search,
              onChanged: (_) => setState(() {}),
              decoration: InputDecoration(
                hintText: 'Search schemes or departments',
                prefixIcon: const Icon(Icons.search),
                filled: true,
                fillColor: AppColors.surface,
                border: OutlineInputBorder(
                  borderRadius: BorderRadius.circular(16),
                  borderSide: BorderSide.none,
                ),
                suffixIcon: _search.text.isEmpty
                    ? null
                    : IconButton(
                        tooltip: 'Clear search',
                        onPressed: () => setState(_search.clear),
                        icon: const Icon(Icons.close),
                      ),
              ),
            ),
            const SizedBox(height: 12),
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  for (final key in filters)
                    Padding(
                      padding: const EdgeInsets.only(right: 6),
                      child: FilterPill(
                        label: key == 'all' ? 'All' : _outcomeLabel(key),
                        selected: _filter == key,
                        onTap: () => setState(() => _filter = key),
                      ),
                    ),
                ],
              ),
            ),
            StudentSection(
              '${filtered.length} scheme${filtered.length == 1 ? '' : 's'}',
            ),
            if (filtered.isEmpty)
              SheetCard(
                child: Column(
                  children: [
                    const Text('No matching schemes'),
                    TextButton(
                      onPressed: () => setState(() {
                        _filter = 'all';
                        _search.clear();
                      }),
                      child: const Text('Reset filters'),
                    ),
                  ],
                ),
              ),
            for (final s in filtered) _schemeCard(s),
            const Text(
              'Rules are provisional. Confirm eligibility with the scholarship office.',
              style: TextStyle(color: AppColors.inkMuted, fontSize: 13),
            ),
          ],
        ),
      ),
    );
  }

  Widget _schemeCard(Map<String, dynamic> scheme) {
    final status = scheme['outcome'] as String;
    final missing = ((scheme['missingDocuments'] as List?) ?? const []).length;
    return SheetCard(
      onTap: () => _openDetails(scheme),
      margin: const EdgeInsets.only(bottom: 10),
      radius: 18,
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              StatusBadge(
                label: _outcomeLabel(status),
                color: _outcomeColor(status),
              ),
              const Spacer(),
              Text(
                '${scheme['schemeCode']}',
                style: const TextStyle(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w600,
                  color: AppColors.inkMuted,
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Text(
            '${scheme['name']}',
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              fontWeight: FontWeight.w700,
              fontSize: 15,
              height: 1.25,
              color: AppColors.ink,
            ),
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: Text(
                  _shortBenefit(scheme),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 13,
                    color: AppColors.primary,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
              if (status == 'conditional' && missing > 0) ...[
                const SizedBox(width: 8),
                Text(
                  '$missing doc${missing == 1 ? '' : 's'} left',
                  style: const TextStyle(
                    fontSize: 11.5,
                    fontWeight: FontWeight.w600,
                    color: AppColors.warning,
                  ),
                ),
              ],
              const SizedBox(width: 4),
              const Icon(
                Icons.chevron_right_rounded,
                size: 19,
                color: AppColors.iconMuted,
              ),
            ],
          ),
        ],
      ),
    );
  }
}

class _SchemeApplyActions extends StatefulWidget {
  const _SchemeApplyActions({
    required this.apiBaseUrl,
    required this.accessToken,
    required this.schemeCode,
    required this.academicYear,
    required this.onDone,
    this.missingDocCount = 0,
    this.onOpenDocuments,
    this.onRefreshToken,
    this.onSignOut,
  });

  final String apiBaseUrl;
  final String accessToken;
  final String schemeCode;
  final String academicYear;
  final int missingDocCount;
  final VoidCallback? onOpenDocuments;
  final VoidCallback onDone;
  final Future<String?> Function()? onRefreshToken;
  final VoidCallback? onSignOut;

  @override
  State<_SchemeApplyActions> createState() => _SchemeApplyActionsState();
}

class _SchemeApplyActionsState extends State<_SchemeApplyActions> {
  bool _busy = false;
  String? _message;

  Future<void> _send(
    bool submit, {
    bool allowRefresh = true,
    String? overrideToken,
  }) async {
    setState(() {
      _busy = true;
      _message = null;
    });
    final client = http.Client();
    try {
      final token = overrideToken ?? widget.accessToken;
      final res = await client
          .post(
            Uri.parse(widget.apiBaseUrl).resolve('/api/student/applications'),
            headers: {
              'Authorization': 'Bearer $token',
              'Content-Type': 'application/json',
            },
            body: jsonEncode({
              'schemeCode': widget.schemeCode,
              'academicYear': widget.academicYear,
              'submit': submit,
            }),
          )
          .timeout(const Duration(seconds: 10));
      if (res.statusCode == 401) {
        if (allowRefresh && widget.onRefreshToken != null) {
          final next = await widget.onRefreshToken!();
          if (next != null && mounted) {
            await _send(submit, allowRefresh: false, overrideToken: next);
            return;
          }
        }
        widget.onSignOut?.call();
        return;
      }
      final body = jsonDecode(res.body) as Map<String, dynamic>;
      if (res.statusCode != 201 && res.statusCode != 200) {
        if (!mounted) return;
        setState(() {
          _message = '${body['error'] ?? 'Could not save application.'}';
          _busy = false;
        });
        return;
      }
      widget.onDone();
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _message = 'Network error. Try again.';
        _busy = false;
      });
    } finally {
      client.close();
    }
  }

  @override
  Widget build(BuildContext context) {
    final blockedByDocs = widget.missingDocCount > 0;
    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (blockedByDocs) ...[
          Text(
            'Upload ${widget.missingDocCount} required doc${widget.missingDocCount == 1 ? '' : 's'} to submit.',
            textAlign: TextAlign.center,
            style: const TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w500,
              color: AppColors.warning,
            ),
          ),
          const SizedBox(height: 8),
        ],
        if (_message != null) ...[
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            margin: const EdgeInsets.only(bottom: 8),
            decoration: BoxDecoration(
              color: AppColors.dangerSoft,
              borderRadius: BorderRadius.circular(10),
            ),
            child: Text(
              _message!,
              style: const TextStyle(fontSize: 12, color: AppColors.danger),
            ),
          ),
        ],
        Row(
          children: [
            Expanded(
              child: LoadingOutlinedButton(
                label: 'Save draft',
                loading: _busy,
                onPressed: () => _send(false),
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: blockedByDocs && widget.onOpenDocuments != null
                  ? LoadingButton(
                      label: 'Upload docs',
                      onPressed: widget.onOpenDocuments,
                    )
                  : LoadingButton(
                      label: 'Submit',
                      loading: _busy,
                      onPressed: blockedByDocs ? null : () => _send(true),
                    ),
            ),
          ],
        ),
      ],
    );
  }
}
