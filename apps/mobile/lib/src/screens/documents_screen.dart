import 'package:flutter/material.dart';

import '../models/scholarship_fixture.dart';
import '../theme.dart';

class DocumentsScreen extends StatelessWidget {
  const DocumentsScreen({super.key, required this.controller});

  final ScholarshipFixtureController controller;

  void _showUploadSheet(BuildContext context, DocItem doc) {
    final fileController = TextEditingController(
      text: doc.code == 'INCOME_CERT_2026'
          ? 'income-certificate-2026.pdf'
          : 'fee-receipt-2026.pdf',
    );
    final sizeController = TextEditingController(text: '184');
    final certController = TextEditingController();
    var originalConfirmed = true;
    String? error;

    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (sheetContext) {
        return StatefulBuilder(
          builder: (ctx, setSheetState) {
            return Padding(
              padding: EdgeInsets.fromLTRB(
                20,
                20,
                20,
                MediaQuery.of(ctx).viewInsets.bottom + 24,
              ),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Upload ${doc.title}',
                    style: const TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w700,
                      color: AppColors.ink,
                    ),
                  ),
                  const SizedBox(height: 4),
                  const Text(
                    'PDF only · Max 256 KB · Original scan (no xerox)',
                    style: TextStyle(fontSize: 12, color: AppColors.inkMuted),
                  ),
                  const SizedBox(height: 16),
                  TextField(
                    controller: fileController,
                    decoration: const InputDecoration(
                      labelText: 'PDF file name (simulated)',
                      filled: true,
                      fillColor: AppColors.canvas,
                    ),
                  ),
                  const SizedBox(height: 12),
                  TextField(
                    controller: sizeController,
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(
                      labelText: 'File size in KB (max 256)',
                      filled: true,
                      fillColor: AppColors.canvas,
                    ),
                  ),
                  if (doc.code == 'INCOME_CERT_2026') ...[
                    const SizedBox(height: 12),
                    TextField(
                      controller: certController,
                      decoration: const InputDecoration(
                        labelText: 'Certificate number (optional)',
                        filled: true,
                        fillColor: AppColors.canvas,
                      ),
                    ),
                  ],
                  const SizedBox(height: 8),
                  CheckboxListTile(
                    value: originalConfirmed,
                    onChanged: (v) =>
                        setSheetState(() => originalConfirmed = v ?? false),
                    contentPadding: EdgeInsets.zero,
                    controlAffinity: ListTileControlAffinity.leading,
                    activeColor: AppColors.primary,
                    title: const Text(
                      'Separate scan of original document (not a photocopy)',
                      style: TextStyle(fontSize: 13),
                    ),
                  ),
                  if (error != null) ...[
                    Text(
                      error!,
                      style: const TextStyle(
                        fontSize: 13,
                        color: AppColors.danger,
                        fontWeight: FontWeight.w500,
                      ),
                    ),
                    const SizedBox(height: 8),
                  ],
                  const SizedBox(height: 8),
                  FilledButton(
                    onPressed: () {
                      final message = controller.uploadDocument(
                        code: doc.code,
                        fileName: fileController.text,
                        sizeKb: int.tryParse(sizeController.text.trim()) ?? 0,
                        originalConfirmed: originalConfirmed,
                        certNumber: certController.text,
                      );
                      if (message != null) {
                        setSheetState(() => error = message);
                      } else {
                        Navigator.of(sheetContext).pop();
                      }
                    },
                    child: const Text('Attach PDF'),
                  ),
                ],
              ),
            );
          },
        );
      },
    );
  }

  void _showLockedDialog(BuildContext context, DocItem doc) {
    showDialog<void>(
      context: context,
      builder: (ctx) => AlertDialog(
        backgroundColor: AppColors.surface,
        title: Text(doc.title),
        content: const Text(
          'This permanent document is already verified in the college ERP and is locked in read-only mode during annual renewal.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(ctx).pop(),
            child: const Text('Close'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final renewals = controller.documents.where((d) => !d.locked).toList();
    final locked = controller.documents.where((d) => d.locked).toList();
    final progress = controller.mandatoryTotal == 0
        ? 0.0
        : controller.mandatoryReady / controller.mandatoryTotal;

    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 14, 20, 16),
        child: Column(
          children: [
            Expanded(
              child: ListView(
                children: [
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.baseline,
                    textBaseline: TextBaseline.alphabetic,
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      const Text(
                        'Documents',
                        style: TextStyle(
                          fontSize: 24,
                          fontWeight: FontWeight.w700,
                          letterSpacing: -0.5,
                          color: AppColors.ink,
                        ),
                      ),
                      Text(
                        '${controller.mandatoryReady} of ${controller.mandatoryTotal}',
                        style: const TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          color: AppColors.primary,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(999),
                    child: LinearProgressIndicator(
                      value: progress,
                      minHeight: 4,
                      backgroundColor: AppColors.border,
                      valueColor: const AlwaysStoppedAnimation(AppColors.primary),
                    ),
                  ),
                  const SizedBox(height: 18),

                  const Padding(
                    padding: EdgeInsets.only(left: 4, bottom: 8),
                    child: Text(
                      'Action required · Renewal',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: AppColors.inkMuted,
                      ),
                    ),
                  ),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    decoration: BoxDecoration(
                      color: AppColors.surface,
                      borderRadius: BorderRadius.circular(18),
                    ),
                    child: Column(
                      children: [
                        for (var i = 0; i < renewals.length; i++)
                          _RenewalRow(
                            doc: renewals[i],
                            isFirst: i == 0,
                            isLast: i == renewals.length - 1,
                            onUpload: () =>
                                _showUploadSheet(context, renewals[i]),
                          ),
                      ],
                    ),
                  ),
                  const Padding(
                    padding: EdgeInsets.fromLTRB(4, 8, 4, 18),
                    child: Text(
                      'PDF only · Max 256 KB · Original scans (no xerox).',
                      style: TextStyle(fontSize: 12, color: AppColors.inkMuted),
                    ),
                  ),

                  const Padding(
                    padding: EdgeInsets.only(left: 4, bottom: 8),
                    child: Text(
                      'Verified from ERP · Read-only',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: AppColors.inkMuted,
                      ),
                    ),
                  ),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    decoration: BoxDecoration(
                      color: AppColors.surface,
                      borderRadius: BorderRadius.circular(18),
                    ),
                    child: Column(
                      children: [
                        for (var i = 0; i < locked.length; i++)
                          InkWell(
                            onTap: () => _showLockedDialog(context, locked[i]),
                            child: Container(
                              height: 48,
                              decoration: BoxDecoration(
                                border: i == locked.length - 1
                                    ? null
                                    : const Border(
                                        bottom: BorderSide(
                                          color: AppColors.divider,
                                        ),
                                      ),
                              ),
                              child: Row(
                                mainAxisAlignment:
                                    MainAxisAlignment.spaceBetween,
                                children: [
                                  Expanded(
                                    child: Text(
                                      locked[i].title,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                        fontSize: 14,
                                        fontWeight: FontWeight.w500,
                                        color: AppColors.ink,
                                      ),
                                    ),
                                  ),
                                  Text(
                                    locked[i].code == 'NCL_CERT'
                                        ? 'Valid Mar 2027'
                                        : 'Locked',
                                    style: TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w500,
                                      color: locked[i].code == 'NCL_CERT'
                                          ? AppColors.success
                                          : AppColors.inkMuted,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            FilledButton(
              onPressed: controller.canResubmit
                  ? () {
                      final err = controller.resubmitApplication();
                      ScaffoldMessenger.of(context).showSnackBar(
                        SnackBar(
                          content: Text(
                            err ?? 'Application resubmitted (Pending).',
                          ),
                        ),
                      );
                    }
                  : null,
              child: Text(
                controller.appStatus == 'Pending'
                    ? 'Application submitted'
                    : 'Resubmit application',
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _RenewalRow extends StatelessWidget {
  const _RenewalRow({
    required this.doc,
    required this.isFirst,
    required this.isLast,
    required this.onUpload,
  });

  final DocItem doc;
  final bool isFirst;
  final bool isLast;
  final VoidCallback onUpload;

  @override
  Widget build(BuildContext context) {
    final uploaded = doc.status == 'uploaded';
    final statusColor = uploaded
        ? AppColors.success
        : doc.code == 'INCOME_CERT_2026'
        ? AppColors.warning
        : AppColors.danger;

    return Container(
      padding: const EdgeInsets.symmetric(vertical: 14),
      decoration: BoxDecoration(
        border: isLast
            ? null
            : const Border(bottom: BorderSide(color: AppColors.divider)),
      ),
      child: Row(
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  doc.title,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w600,
                    color: AppColors.ink,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  doc.subtitle,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w500,
                    color: statusColor,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 12),
          TextButton(
            onPressed: onUpload,
            style: TextButton.styleFrom(
              backgroundColor: uploaded
                  ? AppColors.primaryTint
                  : isFirst
                  ? AppColors.primary
                  : AppColors.primaryTint,
              foregroundColor: uploaded
                  ? AppColors.primary
                  : isFirst
                  ? Colors.white
                  : AppColors.primary,
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 7),
              minimumSize: const Size(0, 34),
              shape: const StadiumBorder(),
            ),
            child: Text(
              uploaded ? 'Replace' : 'Upload',
              style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
            ),
          ),
        ],
      ),
    );
  }
}
