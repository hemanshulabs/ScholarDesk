# ScholarDesk agent guide

## Project context

For the college demo, the owner selected the Civil Engineering CAP Round I workbook as the student register. Match students by Application ID and confirm their verified account email separately. The ERP description below records the original SRS.

ScholarDesk supports the scholarship section at K. K. Wagh Polytechnic, Nashik. The college ERP supplies student, admission, academic, category, and existing document information. ScholarDesk reuses verified permanent documents, manages year-specific renewals, checks eligibility and required documents, and records the staff review and approval workflow. Students can track applications. Authorised staff and administrators can review reports and historical records.

## Source and approval

- Use the [project SRS](../project-document.pdf) and recorded owner decisions for requirements, [plan.md](plan.md) for sequencing, and [todo.md](todo.md) for traceability.
- The project owner approved the scaffold and a [foundation milestone](foundation.md) covering sign-in, roles, and academic-year setup. Wait for explicit approval before expanding scholarship features, connecting to the ERP, or deploying resources.
- Record decisions awaiting college confirmation in the checklist. Record the decision and its source before implementing the affected policy. Treat the scheme figures as 2026–27 reference data pending confirmation against official scheme rules.

## Rules agents must preserve

- Use the unique ERP student identity and associate applications and documents with the relevant student and academic year. Keep historical certificates, applications, status changes, and verification records available.
- Expose verified permanent documents in read-only mode and prevent duplicate upload or replacement during routine renewal. Follow the confirmed college policy for authorised correction.
- Accept the current valid income certificate when the scheme and college rules require it. Preserve its academic year, number, upload date, validity, and verification status. Apply upload rules per document.
- Derive eligibility and checklists from academic-year configuration. Account for scheme, category, family income, admission year, academic year, applicable conditions, required documents, and certificate validity.
- Apply permissions to protected records and actions, including document access and reports. Restrict student personal, category, and financial data to authorised users.
- Block final verification when mandatory documents are missing. Flag expired or invalid certificates, record verification remarks and rejection reasons, and enforce the college's approval hierarchy.
- Record uploads, verification, approvals, rejections, and status changes in the audit history.

## Working conventions after approval

- Trace each change to a checklist ID and record any owner decision that changes the requirement.
- Use synthetic student and certificate records for development fixtures. Keep ERP credentials and real student records out of repository files, fixtures, and logs.
- Verify through the relevant student, staff, HOD, or administrator workflow. Label ERP verification with the connection used, such as fixtures or the approved college ERP environment.
- Keep incomplete or unverified items open. Record verification evidence with each completed item.
