import 'package:flutter/material.dart';

import '../models/scholarship_fixture.dart';
import '../theme.dart';

class HomeScreen extends StatelessWidget {
  const HomeScreen({
    super.key,
    required this.controller,
    required this.onOpenDocuments,
  });

  final ScholarshipFixtureController controller;
  final VoidCallback onOpenDocuments;

  @override
  Widget build(BuildContext context) {
    final isReturned = controller.appStatus == 'Returned for Correction';

    return SafeArea(
      child: ListView(
        padding: const EdgeInsets.fromLTRB(20, 14, 20, 20),
        children: [
          Row(
            children: [
              const Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      ScholarshipFixtureController.studentName,
                      style: TextStyle(
                        fontSize: 24,
                        fontWeight: FontWeight.w700,
                        letterSpacing: -0.5,
                        color: AppColors.ink,
                      ),
                    ),
                    SizedBox(height: 2),
                    Text(
                      '${ScholarshipFixtureController.erpStudentId} · ${ScholarshipFixtureController.yearDepartment}',
                      style: TextStyle(fontSize: 13, color: AppColors.inkMuted),
                    ),
                  ],
                ),
              ),
              Container(
                width: 40,
                height: 40,
                decoration: const BoxDecoration(
                  color: AppColors.surface,
                  shape: BoxShape.circle,
                ),
                child: const Icon(
                  Icons.notifications_outlined,
                  size: 20,
                  color: AppColors.ink,
                ),
              ),
            ],
          ),
          const SizedBox(height: 18),

          // Primary flat white status sheet
          Container(
            padding: const EdgeInsets.all(20),
            decoration: BoxDecoration(
              color: AppColors.surface,
              borderRadius: BorderRadius.circular(20),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text(
                      ScholarshipFixtureController.appId,
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w500,
                        color: AppColors.inkMuted,
                      ),
                    ),
                    Text(
                      controller.appStatus,
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: isReturned
                            ? AppColors.warning
                            : AppColors.primary,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                const Text(
                  ScholarshipFixtureController.schemeShort,
                  style: TextStyle(
                    fontSize: 20,
                    fontWeight: FontWeight.w700,
                    letterSpacing: -0.4,
                    color: AppColors.ink,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  controller.latestRemark,
                  style: const TextStyle(
                    fontSize: 13,
                    height: 1.45,
                    color: AppColors.inkSecondary,
                  ),
                ),
                const SizedBox(height: 18),
                FilledButton(
                  onPressed: onOpenDocuments,
                  child: Text(
                    isReturned ? 'Update documents' : 'View checklist',
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),

          // Two summary tiles
          Row(
            children: [
              const Expanded(
                child: _MetricTile(
                  value: ScholarshipFixtureController.annualIncomeLabel,
                  label: 'Annual income',
                  valueColor: AppColors.ink,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: _MetricTile(
                  value:
                      '${controller.mandatoryReady} / ${controller.mandatoryTotal}',
                  label: 'Docs ready',
                  valueColor: AppColors.primary,
                ),
              ),
            ],
          ),
          const SizedBox(height: 18),

          const Padding(
            padding: EdgeInsets.only(left: 4, bottom: 8),
            child: Text(
              'ERP record',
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
            child: const Column(
              children: [
                _RecordRow('Category', ScholarshipFixtureController.category),
                _RecordRow(
                  'Admission no.',
                  ScholarshipFixtureController.admissionNumber,
                ),
                _RecordRow(
                  'NCL valid until',
                  ScholarshipFixtureController.nclValidity,
                ),
                _RecordRow(
                  '2025–26 status',
                  'Approved',
                  valueColor: AppColors.success,
                  isLast: true,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _MetricTile extends StatelessWidget {
  const _MetricTile({
    required this.value,
    required this.label,
    required this.valueColor,
  });

  final String value;
  final String label;
  final Color valueColor;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        color: AppColors.surface,
        borderRadius: BorderRadius.circular(18),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            value,
            style: TextStyle(
              fontSize: 22,
              fontWeight: FontWeight.w700,
              letterSpacing: -0.5,
              color: valueColor,
            ),
          ),
          const SizedBox(height: 4),
          Text(
            label,
            style: const TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w500,
              color: AppColors.inkMuted,
            ),
          ),
        ],
      ),
    );
  }
}

class _RecordRow extends StatelessWidget {
  const _RecordRow(
    this.label,
    this.value, {
    this.valueColor = AppColors.ink,
    this.isLast = false,
  });

  final String label;
  final String value;
  final Color valueColor;
  final bool isLast;

  @override
  Widget build(BuildContext context) {
    return Container(
      height: 50,
      decoration: BoxDecoration(
        border: isLast
            ? null
            : const Border(bottom: BorderSide(color: AppColors.divider)),
      ),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(
            label,
            style: const TextStyle(fontSize: 14, color: AppColors.inkSecondary),
          ),
          Text(
            value,
            style: TextStyle(
              fontSize: 14,
              fontWeight: FontWeight.w600,
              color: valueColor,
            ),
          ),
        ],
      ),
    );
  }
}
