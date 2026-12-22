import 'package:flutter/foundation.dart';

class DocItem {
  DocItem({
    required this.code,
    required this.title,
    required this.subtitle,
    required this.locked,
    required this.mandatory,
    required this.status,
    this.certificateNumber,
    this.sizeKb,
  });

  final String code;
  final String title;
  String subtitle;
  final bool locked;
  final bool mandatory;
  String status; // verified | uploaded | missing
  String? certificateNumber;
  int? sizeKb;
}

class SchemeItem {
  const SchemeItem({
    required this.id,
    required this.title,
    required this.department,
    required this.subtitle,
    required this.eligible,
    required this.tuitionExamLabel,
    required this.maintenanceLabel,
    required this.reason,
  });

  final String id;
  final String title;
  final String department;
  final String subtitle;
  final bool eligible;
  final String tuitionExamLabel;
  final String maintenanceLabel;
  final String reason;
}

// Synthetic development fixture matching apps/api/src/scholarship/fixtures.ts.
class ScholarshipFixtureController extends ChangeNotifier {
  static const studentName = 'Aarav Kulkarni';
  static const erpStudentId = 'KKWP26-CO-0412';
  static const yearDepartment = 'TY Computer · 2026–27';
  static const category = 'OBC';
  static const annualIncomeLabel = '₹1.85L';
  static const admissionNumber = 'ADM-2024-1187';
  static const nclValidity = '31 Mar 2027';
  static const appId = 'APP-2026-0412';
  static const schemeShort = 'OBC Post-Matric';

  String appStatus = 'Returned for Correction';
  String latestRemark = 'Upload 2026–27 Income Certificate (PDF ≤ 256 KB).';
  bool hasNotification = true;

  final List<SchemeItem> schemes = const [
    SchemeItem(
      id: 'SCH-09',
      title: 'Post-Matric Scholarship to OBC Students',
      department: 'VJNT, OBC & SBC WELFARE',
      subtitle: 'Income ≤ ₹2.5L · Girls 100% · Dev fee: None',
      eligible: true,
      tuitionExamLabel: '50%',
      maintenanceLabel: '₹1,700',
      reason: '',
    ),
    SchemeItem(
      id: 'SCH-12',
      title: 'OBC Tuition & Exam Fee Freeship',
      department: 'VJNT, OBC & SBC WELFARE',
      subtitle: 'Freeship above threshold',
      eligible: false,
      tuitionExamLabel: '50%',
      maintenanceLabel: '—',
      reason: 'Requires income above ₹2,50,000',
    ),
    SchemeItem(
      id: 'SCH-01',
      title: 'Dr. Panjabrao Deshmukh Nirvah Bhatta',
      department: 'DIRECTORATE OF TECHNICAL EDUCATION',
      subtitle: 'Hostel maintenance allowance',
      eligible: false,
      tuitionExamLabel: '—',
      maintenanceLabel: 'Up to ₹51,000',
      reason: 'EBC, EWS, or SEBC category only',
    ),
  ];

  final List<DocItem> documents = [
    DocItem(
      code: 'INCOME_CERT_2026',
      title: 'Income Certificate',
      subtitle: '2026–27 · Annual renewal',
      locked: false,
      mandatory: true,
      status: 'missing',
    ),
    DocItem(
      code: 'FEE_RECEIPT_2026',
      title: 'Admission Fee Receipt',
      subtitle: 'Missing',
      locked: false,
      mandatory: true,
      status: 'missing',
    ),
    DocItem(
      code: 'CASTE_CERT',
      title: 'Caste Certificate',
      subtitle: 'Verified in ERP',
      locked: true,
      mandatory: true,
      status: 'verified',
    ),
    DocItem(
      code: 'NCL_CERT',
      title: 'Non-Creamy Layer',
      subtitle: 'Valid Mar 2027',
      locked: true,
      mandatory: true,
      status: 'verified',
    ),
    DocItem(
      code: 'DOMICILE_CERT',
      title: 'Domicile Certificate',
      subtitle: 'Verified in ERP',
      locked: true,
      mandatory: true,
      status: 'verified',
    ),
    DocItem(
      code: 'SSC_HSC_LC',
      title: 'SSC & HSC Marksheets + LC',
      subtitle: 'Verified in ERP',
      locked: true,
      mandatory: true,
      status: 'verified',
    ),
    DocItem(
      code: 'COMMON_SET',
      title: 'Admission, Ration & Declaration',
      subtitle: 'Verified in ERP',
      locked: true,
      mandatory: true,
      status: 'verified',
    ),
  ];

  int get mandatoryTotal => documents.where((d) => d.mandatory).length;
  int get mandatoryReady => documents
      .where((d) => d.mandatory && (d.status == 'verified' || d.status == 'uploaded'))
      .length;
  bool get canResubmit =>
      appStatus == 'Returned for Correction' && mandatoryReady == mandatoryTotal;

  String? uploadDocument({
    required String code,
    required String fileName,
    required int sizeKb,
    required bool originalConfirmed,
    String? certNumber,
  }) {
    final doc = documents.firstWhere((d) => d.code == code);
    if (doc.locked) {
      return 'Verified permanent documents are locked during renewal.';
    }
    if (!fileName.trim().toLowerCase().endsWith('.pdf')) {
      return 'Only PDF files are accepted.';
    }
    if (sizeKb <= 0 || sizeKb > 256) {
      return 'Maximum file size is 256 KB per document.';
    }
    if (!originalConfirmed) {
      return 'Confirm this is a separate scan of the original (no xerox).';
    }
    doc.status = 'uploaded';
    doc.sizeKb = sizeKb;
    doc.certificateNumber =
        (certNumber != null && certNumber.trim().isNotEmpty) ? certNumber.trim() : null;
    doc.subtitle = doc.certificateNumber != null
        ? '${doc.certificateNumber} · $sizeKb KB PDF'
        : 'Uploaded · $sizeKb KB PDF';
    notifyListeners();
    return null;
  }

  String? resubmitApplication() {
    if (!canResubmit) {
      return 'Upload all mandatory documents before resubmitting.';
    }
    appStatus = 'Pending';
    latestRemark = 'Resubmitted with updated 2026–27 documents.';
    hasNotification = false;
    notifyListeners();
    return null;
  }
}
