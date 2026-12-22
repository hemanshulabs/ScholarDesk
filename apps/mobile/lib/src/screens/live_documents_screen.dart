import 'dart:convert';
import 'dart:typed_data';

import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart';

import '../format.dart';
import '../theme.dart';
import '../student_summary.dart';
import 'pdf_preview.dart';
import '../widgets.dart';

class LiveDocumentsScreen extends StatefulWidget {
  const LiveDocumentsScreen({
    super.key,
    required this.apiBaseUrl,
    required this.accessToken,
    this.onRefreshToken,
    this.onSignOut,
  });

  final String apiBaseUrl;
  final String accessToken;
  final Future<String?> Function()? onRefreshToken;
  final VoidCallback? onSignOut;

  @override
  State<LiveDocumentsScreen> createState() => _LiveDocumentsScreenState();
}

class _LiveDocumentsScreenState extends State<LiveDocumentsScreen> {
  bool _loading = true;
  bool _unlinked = false;
  String? _error;
  Map<String, dynamic>? _checklist;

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
              Uri.parse(
                widget.apiBaseUrl,
              ).resolve('/api/student/documents/checklist'),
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
              'Could not load document checklist (HTTP ${response.statusCode}).';
          _loading = false;
        });
        return;
      }
      setState(() {
        _checklist = jsonDecode(response.body) as Map<String, dynamic>;
        _loading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _error = 'Network error loading checklist.';
        _loading = false;
      });
    } finally {
      client.close();
    }
  }

  Color _statusColor(String status) {
    return switch (status) {
      'verified' => AppColors.success,
      'missing' || 'expired' || 'invalid' => AppColors.danger,
      _ => AppColors.warning,
    };
  }

  String _filter = 'All';

  Future<Uint8List> _download(String path) async {
    if (!RegExp(r'^/api/documents/upload/[0-9]+/preview$').hasMatch(path)) {
      throw const FormatException('Invalid file reference');
    }
    var token = widget.accessToken;
    final client = http.Client();
    try {
      for (var attempt = 0; attempt < 2; attempt++) {
        final request =
            http.Request('GET', Uri.parse(widget.apiBaseUrl).resolve(path))
              ..followRedirects = false
              ..headers['Authorization'] = 'Bearer $token';
        final response = await client
            .send(request)
            .then(http.Response.fromStream)
            .timeout(const Duration(seconds: 15));
        if (response.statusCode == 200 &&
            response.headers['content-type']?.split(';').first ==
                'application/pdf') {
          return response.bodyBytes;
        }
        if (!mounted || response.statusCode != 401 || attempt > 0) break;
        final next = await widget.onRefreshToken?.call();
        if (next == null || !mounted) break;
        token = next;
      }
      throw const FormatException('File unavailable');
    } finally {
      client.close();
    }
  }

  void _view(Map<String, dynamic> doc) {
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => PdfPreviewScreen(
          title: doc['fileName'] ?? doc['title'],
          load: () => _download(doc['previewUrl']),
        ),
      ),
    );
  }

  String _formatStatus(String status) => titleStatus(status);

  void _showDocumentDetails(Map<String, dynamic> doc) {
    final locked = doc['locked'] == true;
    final cert = doc['certificateNumber'] as String?;
    final validUntil = doc['validUntil'] as String?;
    final remarks = doc['remarks'] as String?;
    final status = '${doc['status']}';
    final hasPdf = doc['source'] == 'upload' && doc['previewUrl'] != null;
    final fileName = doc['fileName'] as String?;
    final sizeBytes = (doc['sizeBytes'] as num?)?.toInt();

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
              label: _formatStatus(status),
              color: _statusColor(status),
            ),
            if (locked) ...[
              const SizedBox(width: 10),
              const Icon(
                Icons.lock_outline_rounded,
                size: 13.5,
                color: AppColors.inkMuted,
              ),
              const SizedBox(width: 3),
              const Text(
                'Locked',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: AppColors.inkMuted,
                ),
              ),
            ],
          ],
        ),
        title: '${doc['title']}',
        body: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 14),
              decoration: BoxDecoration(
                color: AppColors.inset,
                borderRadius: BorderRadius.circular(14),
              ),
              child: Column(
                children: [
                  KvRow(
                    'Source',
                    switch (doc['source']) {
                      'upload' => 'My uploads',
                      'erp' => 'College record',
                      _ => 'Not uploaded',
                    },
                    isLast: cert == null && validUntil == null && fileName == null,
                  ),
                  if (fileName != null)
                    KvRow(
                      'File',
                      sizeBytes != null
                          ? '$fileName (${(sizeBytes / 1024).ceil()} KB)'
                          : fileName,
                      isLast: cert == null && validUntil == null,
                    ),
                  if (cert != null)
                    KvRow('Certificate no.', cert, isLast: validUntil == null),
                  if (validUntil != null)
                    KvRow('Valid until', validUntil, isLast: true),
                ],
              ),
            ),
            if (locked) ...[
              const SizedBox(height: 12),
              const Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Icon(
                    Icons.lock_outline_rounded,
                    size: 15,
                    color: AppColors.inkMuted,
                  ),
                  SizedBox(width: 7),
                  Expanded(
                    child: Text(
                      'Verified permanent document locked during annual renewal.',
                      style: TextStyle(
                        fontSize: 12,
                        height: 1.35,
                        color: AppColors.inkMuted,
                      ),
                    ),
                  ),
                ],
              ),
            ],
            if (remarks != null) ...[
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
                decoration: BoxDecoration(
                  color: AppColors.warningSoft,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Text(
                  'Remark: $remarks',
                  style: const TextStyle(fontSize: 12.5, color: AppColors.warning),
                ),
              ),
            ],
          ],
        ),
        footer: hasPdf && !locked
            ? Row(
                children: [
                  Expanded(
                    child: LoadingOutlinedButton(
                      label: 'View PDF',
                      icon: Icons.visibility_outlined,
                      onPressed: () {
                        Navigator.of(ctx).pop();
                        _view(doc);
                      },
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: LoadingButton(
                      label: 'Replace',
                      icon: Icons.upload_file_outlined,
                      onPressed: () {
                        Navigator.of(ctx).pop();
                        _openUploadSheet(doc);
                      },
                    ),
                  ),
                ],
              )
            : hasPdf
                ? LoadingButton(
                    label: 'View PDF',
                    icon: Icons.visibility_outlined,
                    onPressed: () {
                      Navigator.of(ctx).pop();
                      _view(doc);
                    },
                  )
                : !locked
                    ? LoadingButton(
                        label: status == 'missing' ? 'Upload PDF' : 'Replace PDF',
                        icon: Icons.upload_file_outlined,
                        onPressed: () {
                          Navigator.of(ctx).pop();
                          _openUploadSheet(doc);
                        },
                      )
                    : LoadingOutlinedButton(
                        label: 'Close',
                        onPressed: () => Navigator.of(ctx).pop(),
                      ),
      ),
    );
  }

  Future<void> _openUploadSheet(Map<String, dynamic> doc) async {
    final docCode = '${doc['docCode']}';
    final certCtrl = TextEditingController(
      text: doc['certificateNumber'] as String? ?? '',
    );
    final validCtrl = TextEditingController(
      text: doc['validUntil'] as String? ?? '',
    );
    String? fileName;
    Uint8List? fileBytes;
    var originalConfirmed = false;
    var uploading = false;
    String? uploadError;

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(28)),
      ),
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) {
          Future<void> pickPdf() async {
            try {
              final files = await FilePicker.pickFiles(
                type: FileType.custom,
                allowedExtensions: const ['pdf'],
              );
              if (!ctx.mounted || files.isEmpty) return;
              final file = files.first;
              setSheetState(() {
                fileName = null;
                fileBytes = null;
                uploadError = null;
              });
              if ((await file.length() ?? 0) > 262144) {
                throw const FormatException('File exceeds the 256 KB limit.');
              }
              final bytes = await file.readAsBytes();
              if (!ctx.mounted) return;
              if (bytes.length > 262144 ||
                  bytes.length < 5 ||
                  String.fromCharCodes(bytes.take(5)) != '%PDF-') {
                throw const FormatException('Choose a valid PDF up to 256 KB.');
              }
              setSheetState(() {
                fileName = file.name;
                fileBytes = bytes;
              });
            } catch (e) {
              if (!ctx.mounted) return;
              setSheetState(
                () => uploadError = e is FormatException
                    ? e.message
                    : 'Could not open the file. Choose another PDF.',
              );
            }
          }

          Future<void> submitUpload({
            bool allowRefresh = true,
            String? overrideToken,
          }) async {
            if (fileBytes == null || fileName == null) {
              setSheetState(() => uploadError = 'Choose a PDF file first.');
              return;
            }
            if (!originalConfirmed) {
              setSheetState(
                () => uploadError =
                    'Confirm this is an original scan (no photocopy/xerox).',
              );
              return;
            }
            final validUntil = validCtrl.text.trim();
            if (validUntil.isNotEmpty &&
                !RegExp(r'^\d{4}-\d{2}-\d{2}$').hasMatch(validUntil)) {
              setSheetState(
                () => uploadError = 'Enter valid until date as YYYY-MM-DD.',
              );
              return;
            }
            setSheetState(() {
              uploading = true;
              uploadError = null;
            });
            try {
              final token = overrideToken ?? widget.accessToken;
              final req =
                  http.MultipartRequest(
                      'POST',
                      Uri.parse(
                        widget.apiBaseUrl,
                      ).resolve('/api/student/documents/$docCode/upload'),
                    )
                    ..headers['Authorization'] = 'Bearer $token'
                    ..fields['originalScanConfirmed'] = 'true'
                    ..fields['academicYear'] =
                        '${doc['academicYear'] ?? '2026-27'}';
              if (certCtrl.text.trim().isNotEmpty) {
                req.fields['certificateNumber'] = certCtrl.text.trim();
              }
              if (validCtrl.text.trim().isNotEmpty) {
                req.fields['validUntil'] = validCtrl.text.trim();
              }
              req.files.add(
                http.MultipartFile.fromBytes(
                  'file',
                  fileBytes!,
                  filename: fileName!,
                  contentType: MediaType('application', 'pdf'),
                ),
              );
              final res = await req
                  .send()
                  .then(http.Response.fromStream)
                  .timeout(const Duration(seconds: 20));
              if (!mounted) return;
              if (res.statusCode == 401) {
                if (allowRefresh && widget.onRefreshToken != null) {
                  final next = await widget.onRefreshToken!();
                  if (next != null) {
                    await submitUpload(allowRefresh: false, overrideToken: next);
                    return;
                  }
                }
                if (ctx.mounted) Navigator.of(ctx).pop();
                widget.onSignOut?.call();
                return;
              }
              final body = jsonDecode(res.body) as Map<String, dynamic>;
              if (res.statusCode != 200) {
                if (!ctx.mounted) return;
                setSheetState(() {
                  uploadError =
                      '${body['error'] ?? 'Upload failed (HTTP ${res.statusCode}).'}';
                  uploading = false;
                });
                return;
              }
              if (ctx.mounted) Navigator.of(ctx).pop();
              if (!mounted) return;
              setState(() => _filter = 'Uploads');
              await _load();
            } catch (_) {
              if (!ctx.mounted) return;
              setSheetState(() {
                uploadError = 'Network error uploading PDF.';
                uploading = false;
              });
            }
          }

          return SheetDrawerScaffold(
            avoidKeyboard: true,
            title: '${doc['title']}',
            subtitle: 'PDF only · Max 256 KB · Original scan',
            body: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (fileBytes == null)
                  LoadingOutlinedButton(
                    label: 'Choose PDF file',
                    icon: Icons.picture_as_pdf_outlined,
                    onPressed: uploading ? null : pickPdf,
                  )
                else
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 14,
                      vertical: 10,
                    ),
                    decoration: BoxDecoration(
                      color: AppColors.inset,
                      borderRadius: BorderRadius.circular(14),
                    ),
                    child: Row(
                      children: [
                        const Icon(
                          Icons.picture_as_pdf_outlined,
                          size: 20,
                          color: AppColors.primary,
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                fileName ?? 'document.pdf',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 13,
                                  fontWeight: FontWeight.w600,
                                  color: AppColors.ink,
                                ),
                              ),
                              Text(
                                '${(fileBytes!.length / 1024).toStringAsFixed(1)} KB',
                                style: const TextStyle(
                                  fontSize: 11.5,
                                  color: AppColors.success,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                            ],
                          ),
                        ),
                        IconButton(
                          tooltip: 'Preview PDF',
                          visualDensity: VisualDensity.compact,
                          onPressed: uploading
                              ? null
                              : () {
                                  final selected = fileBytes!;
                                  Navigator.of(ctx).push(
                                    MaterialPageRoute<void>(
                                      builder: (_) => PdfPreviewScreen(
                                        title: fileName!,
                                        load: () async => selected,
                                      ),
                                    ),
                                  );
                                },
                          icon: const Icon(
                            Icons.visibility_outlined,
                            size: 19,
                            color: AppColors.primary,
                          ),
                        ),
                        IconButton(
                          tooltip: 'Change file',
                          visualDensity: VisualDensity.compact,
                          onPressed: uploading ? null : pickPdf,
                          icon: const Icon(
                            Icons.swap_horiz_rounded,
                            size: 19,
                            color: AppColors.inkSecondary,
                          ),
                        ),
                      ],
                    ),
                  ),
                const SizedBox(height: 12),
                TextField(
                  controller: certCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Certificate number (optional)',
                  ),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: validCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Valid until YYYY-MM-DD (optional)',
                  ),
                ),
                const SizedBox(height: 8),
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  dense: true,
                  value: originalConfirmed,
                  onChanged: uploading
                      ? null
                      : (v) => setSheetState(
                          () => originalConfirmed = v ?? false,
                        ),
                  title: const Text(
                    'Clear scan of the original document (no photocopy).',
                    style: TextStyle(
                      fontSize: 12.5,
                      color: AppColors.inkSecondary,
                    ),
                  ),
                ),
                if (uploadError != null) ...[
                  const SizedBox(height: 6),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 12,
                      vertical: 8,
                    ),
                    decoration: BoxDecoration(
                      color: AppColors.dangerSoft,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Text(
                      uploadError!,
                      style: const TextStyle(
                        fontSize: 12,
                        color: AppColors.danger,
                      ),
                    ),
                  ),
                ],
              ],
            ),
            footer: LoadingButton(
              label: 'Submit document',
              loading: uploading,
              onPressed: submitUpload,
            ),
          );
        },
      ),
    );
    certCtrl.dispose();
    validCtrl.dispose();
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
        title: 'Could not load documents',
        message: _error!,
        actionLabel: 'Retry',
        onAction: _load,
      );
    }
    if (_unlinked || _checklist == null) {
      return StateNoticeCard(
        icon: Icons.folder_off_outlined,
        color: AppColors.warning,
        title: 'No checklist available',
        message: 'Open Home to complete your student profile.',
        actionLabel: 'Check again',
        onAction: _load,
      );
    }

    final summary = _checklist!['summary'] as Map<String, dynamic>;
    final docs = (_checklist!['documents'] as List<dynamic>)
        .cast<Map<String, dynamic>>();
    final history = ((_checklist!['history'] as List?) ?? [])
        .cast<Map<String, dynamic>>();
    final ready = summary['mandatoryReady'] as int;
    final total = summary['mandatoryTotal'] as int;
    bool needsFile(Map<String, dynamic> d) =>
        d['locked'] != true &&
        const [
          'missing',
          'expired',
          'returned',
          'invalid',
          'rejected',
        ].contains(d['status']);
    final actions = docs.where(needsFile).toList();
    final groups = <String, List<Map<String, dynamic>>>{
      'Required': actions.where((d) => d['mandatory'] == true).toList(),
      'Additional documents': actions
          .where((d) => d['mandatory'] != true)
          .toList(),
      if (_filter == 'All')
        'On file': docs.where((d) => !needsFile(d)).toList(),
    };
    return SafeArea(
      child: RefreshIndicator(
        onRefresh: _load,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.fromLTRB(18, 18, 18, 28),
          children: [
            ScreenHeader(
              title: 'Documents',
              subtitle: 'Academic year ${_checklist!['academicYear']}',
            ),
            const SizedBox(height: 18),
            StudentSummary(
              label: 'Required documents',
              title: '$ready of $total ready',
              detail: 'Upload original scans as PDFs up to 256 KB each.',
              symbol: const Icon(Icons.folder_copy_outlined),
              footer: ClipRRect(
                borderRadius: BorderRadius.circular(8),
                child: LinearProgressIndicator(
                  value: total == 0 ? 0 : ready / total,
                  minHeight: 7,
                  color: const Color(0xffadf3c7),
                  backgroundColor: Colors.white24,
                ),
              ),
            ),
            const SizedBox(height: 18),
            Wrap(
              spacing: 7,
              runSpacing: 6,
              children: [
                for (final item in ['All', 'To do', 'Uploads'])
                  FilterPill(
                    label: switch (item) {
                      'All' => 'All ${docs.length}',
                      'To do' => 'To do ${actions.length}',
                      _ => 'Uploads ${history.length}',
                    },
                    selected: _filter == item,
                    onTap: () => setState(() => _filter = item),
                  ),
              ],
            ),
            if (_filter == 'Uploads') ...[
              const StudentSection('Upload history'),
              if (history.isEmpty)
                const SheetCard(
                  child: Text('Your uploaded PDFs will appear here.'),
                ),
              for (final file in history) _fileCard(file, history: true),
            ] else ...[
              if (groups.values.every((g) => g.isEmpty))
                const Padding(
                  padding: EdgeInsets.all(22),
                  child: Text(
                    'No documents to upload.',
                    textAlign: TextAlign.center,
                  ),
                ),
              for (final group in groups.entries)
                if (group.value.isNotEmpty) ...[
                  StudentSection(group.key),
                  for (final doc in group.value) _fileCard(doc),
                ],
            ],
          ],
        ),
      ),
    );
  }

  Widget _fileCard(Map<String, dynamic> doc, {bool history = false}) {
    final status = (doc['status'] ?? doc['verificationStatus']) as String;
    final available =
        doc['previewUrl'] != null && (history || doc['source'] == 'upload');
    final color = _statusColor(status);
    final locked = doc['locked'] == true;
    return SheetCard(
      margin: const EdgeInsets.only(bottom: 10),
      radius: 18,
      padding: const EdgeInsets.all(15),
      onTap: history ? () => _view(doc) : () => _showDocumentDetails(doc),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              TonalIconTile(
                icon: locked
                    ? Icons.lock_outline
                    : available
                    ? Icons.picture_as_pdf_outlined
                    : Icons.description_outlined,
                size: 42,
                radius: 13,
                iconSize: 21,
                iconColor: color,
                backgroundColor: color.withValues(alpha: 0.08),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      doc['title'],
                      style: const TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w700,
                        height: 1.3,
                      ),
                    ),
                    const SizedBox(height: 5),
                    StatusBadge(label: _formatStatus(status), color: color),
                  ],
                ),
              ),
              const Icon(Icons.chevron_right, color: AppColors.iconMuted),
            ],
          ),
          if (available) ...[
            const SizedBox(height: 12),
            Text(
              doc['fileName'] ?? 'PDF',
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                fontSize: 13,
                color: AppColors.inkSecondary,
              ),
            ),
            Text(
              '${doc['academicYear']} · Version ${doc['version']} · ${((doc['sizeBytes'] as num) / 1024).ceil()} KB',
              style: const TextStyle(fontSize: 12, color: AppColors.inkMuted),
            ),
          ],
          if (doc['remarks'] != null || doc['verificationRemarks'] != null)
            Padding(
              padding: const EdgeInsets.only(top: 8),
              child: Text(
                '${doc['remarks'] ?? doc['verificationRemarks']}',
                style: const TextStyle(color: AppColors.warning),
              ),
            ),
          if (available || !locked)
            Wrap(
              spacing: 8,
              children: [
                if (available)
                  TextButton.icon(
                    onPressed: () => _view(doc),
                    icon: const Icon(Icons.visibility_outlined, size: 18),
                    label: const Text('View PDF'),
                  ),
                if (!history && !locked && (!available || status != 'verified'))
                  TextButton.icon(
                    onPressed: () => _openUploadSheet(doc),
                    icon: const Icon(Icons.upload_file, size: 18),
                    label: Text(available ? 'Replace PDF' : 'Upload PDF'),
                  ),
              ],
            ),
        ],
      ),
    );
  }
}
