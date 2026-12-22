import 'package:flutter/material.dart';

import '../theme.dart';
import '../widgets.dart';

class SignInScreen extends StatefulWidget {
  const SignInScreen({
    super.key,
    required this.oidcConfigured,
    required this.onLiveSignIn,
    this.onEnterDemo,
    this.statusMessage,
  });

  final bool oidcConfigured;
  final Future<void> Function() onLiveSignIn;
  final VoidCallback? onEnterDemo;
  final String? statusMessage;

  @override
  State<SignInScreen> createState() => _SignInScreenState();
}

class _SignInScreenState extends State<SignInScreen> {
  bool _busy = false;

  Future<void> _submit() async {
    if (_busy || !widget.oidcConfigured) return;
    setState(() => _busy = true);
    try {
      await widget.onLiveSignIn();
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final message = widget.oidcConfigured
        ? widget.statusMessage
        : 'Sign-in is unavailable in this build. Contact the scholarship office.';
    return AccountLayout(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Text(
            'Sign in to continue',
            style: TextStyle(
              fontSize: 21,
              fontWeight: FontWeight.w700,
              letterSpacing: -0.45,
              color: AppColors.ink,
            ),
          ),
          const SizedBox(height: 6),
          const Text(
            'Use your verified email or Google account in the browser to open ScholarDesk.',
            style: TextStyle(
              fontSize: 13.5,
              height: 1.45,
              color: AppColors.inkSecondary,
            ),
          ),
          const SizedBox(height: 18),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            decoration: BoxDecoration(
              color: AppColors.inset,
              borderRadius: BorderRadius.circular(14),
            ),
            child: const Column(
              children: [
                _InfoPoint(
                  icon: Icons.verified_user_outlined,
                  label: 'Secure browser sign-in (OAuth PKCE)',
                ),
                Divider(height: 16, color: AppColors.divider),
                _InfoPoint(
                  icon: Icons.folder_outlined,
                  label: 'Reusable verified docs & annual renewal',
                ),
                Divider(height: 16, color: AppColors.divider),
                _InfoPoint(
                  icon: Icons.track_changes_rounded,
                  label: 'Live eligibility & status tracking',
                ),
              ],
            ),
          ),
          const SizedBox(height: 22),
          LoadingButton(
            label: 'Continue in browser',
            icon: Icons.open_in_new_rounded,
            loading: _busy,
            backgroundColor: AppColors.primary,
            onPressed: widget.oidcConfigured ? _submit : null,
          ),
          if (!_busy && message != null) ...[
            const SizedBox(height: 14),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              decoration: BoxDecoration(
                color: widget.oidcConfigured
                    ? AppColors.warningSoft
                    : AppColors.dangerSoft,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Semantics(
                liveRegion: true,
                child: Text(
                  message,
                  style: TextStyle(
                    fontSize: 12.5,
                    height: 1.4,
                    color: widget.oidcConfigured
                        ? AppColors.warning
                        : AppColors.danger,
                  ),
                ),
              ),
            ),
          ],
          if (widget.onEnterDemo != null) ...[
            const SizedBox(height: 8),
            LoadingTextButton(
              label: 'Preview sample student data',
              onPressed: _busy ? null : widget.onEnterDemo,
            ),
          ],
        ],
      ),
    );
  }
}

class _InfoPoint extends StatelessWidget {
  const _InfoPoint({required this.icon, required this.label});
  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Icon(icon, size: 17, color: AppColors.primary),
        const SizedBox(width: 10),
        Expanded(
          child: Text(
            label,
            style: const TextStyle(
              fontSize: 12.5,
              fontWeight: FontWeight.w500,
              color: AppColors.inkSecondary,
            ),
          ),
        ),
      ],
    );
  }
}

class AccountLayout extends StatelessWidget {
  const AccountLayout({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.canvas,
      body: SingleChildScrollView(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            DecoratedBox(
              decoration: const BoxDecoration(
                gradient: LinearGradient(
                  colors: [Color(0xff103b34), Color(0xff116b59)],
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                ),
                borderRadius: BorderRadius.vertical(
                  bottom: Radius.circular(30),
                ),
              ),
              child: ClipRRect(
                borderRadius: const BorderRadius.vertical(
                  bottom: Radius.circular(30),
                ),
                child: Stack(
                  children: [
                    for (final size in [180.0, 260.0, 340.0])
                      Positioned(
                        right: 36 - size / 2,
                        top: 24 - size / 2,
                        child: Container(
                          width: size,
                          height: size,
                          decoration: BoxDecoration(
                            shape: BoxShape.circle,
                            border: Border.all(color: const Color(0x18ffffff)),
                          ),
                        ),
                      ),
                    SafeArea(
                      bottom: false,
                      child: Padding(
                        padding: const EdgeInsets.fromLTRB(24, 34, 24, 48),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Container(
                              width: 56,
                              height: 56,
                              decoration: BoxDecoration(
                                color: Colors.white,
                                borderRadius: BorderRadius.circular(16),
                              ),
                              clipBehavior: Clip.antiAlias,
                              child: Padding(
                                padding: const EdgeInsets.all(6),
                                child: Image.asset(
                                  'assets/logo/playstore-icon.png',
                                  fit: BoxFit.contain,
                                ),
                              ),
                            ),
                            const SizedBox(height: 18),
                            const Text(
                              'ScholarDesk',
                              style: TextStyle(
                                fontSize: 30,
                                fontWeight: FontWeight.w700,
                                letterSpacing: -0.8,
                                height: 1.1,
                                color: Colors.white,
                              ),
                            ),
                            const SizedBox(height: 4),
                            const Text(
                              'K. K. Wagh Polytechnic, Nashik',
                              style: TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w500,
                                color: Color(0xffbcead9),
                              ),
                            ),
                            const SizedBox(height: 14),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 11,
                                vertical: 5,
                              ),
                              decoration: BoxDecoration(
                                color: const Color(0x22ffffff),
                                borderRadius: BorderRadius.circular(999),
                              ),
                              child: const Text(
                                'A.Y. 2026–27 Scholarship Portal',
                                style: TextStyle(
                                  fontSize: 11.5,
                                  fontWeight: FontWeight.w600,
                                  color: Colors.white,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            Transform.translate(
              offset: const Offset(0, -24),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 20),
                child: Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 420),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        SheetCard(
                          padding: const EdgeInsets.all(22),
                          radius: 24,
                          child: child,
                        ),
                        const SizedBox(height: 18),
                        const Text(
                          'Scholarship Section · Civil Engineering CAP Demo',
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            fontSize: 12,
                            color: AppColors.inkMuted,
                          ),
                        ),
                        const SizedBox(height: 16),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
