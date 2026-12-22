import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_appauth/flutter_appauth.dart';

import 'src/api/account_client.dart';
import 'src/screens/live_applications_screen.dart';
import 'src/screens/live_documents_screen.dart';
import 'src/screens/live_home_screen.dart';
import 'src/screens/live_schemes_screen.dart';
import 'src/screens/sign_in_screen.dart';
import 'src/screens/student_profile_screen.dart';
import 'src/theme.dart';
import 'src/widgets.dart';

void main() {
  runApp(const ScholarDeskApp());
}

class ScholarDeskApp extends StatelessWidget {
  const ScholarDeskApp({super.key});

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'ScholarDesk',
      debugShowCheckedModeBanner: false,
      theme: scholarDeskTheme(),
      home: const _AppGate(),
    );
  }
}

class _AppGate extends StatefulWidget {
  const _AppGate();

  @override
  State<_AppGate> createState() => _AppGateState();
}

class _AppGateState extends State<_AppGate> {
  static const apiBaseUrl = String.fromEnvironment(
    'API_BASE_URL',
    defaultValue: 'https://scholardesk-api.scholardesk.workers.dev',
  );
  static const account = AccountClient(apiBaseUrl);

  bool _restoring = true;
  bool _entered = false;
  AccountAccessStatus? _pendingStatus;
  String? _accessToken;
  String? _refreshToken;
  String? _idToken;
  DateTime? _expiresAt;
  bool _retrying = false;
  bool _refreshing = false;
  String? _roleLabel;
  String? _authMessage;
  int _tabIndex = 0;
  Timer? _expiryTimer;

  @override
  void initState() {
    super.initState();
    _restoreSession();
  }

  Future<void> _restoreSession() async {
    final restored = await account.restoreSession();
    if (!mounted) return;
    if (restored != null) {
      _applySession(restored);
    }
    setState(() => _restoring = false);
  }

  void _scheduleTokenTimer(DateTime expiresAt) {
    _expiryTimer?.cancel();
    final remaining = expiresAt.difference(DateTime.now());
    const refreshLead = Duration(seconds: 60);
    final wait = _refreshToken != null && remaining > refreshLead
        ? remaining - refreshLead
        : remaining;
    _expiryTimer = Timer(wait.isNegative ? Duration.zero : wait, () {
      if (!mounted) return;
      unawaited(_handleTokenTimeout());
    });
  }

  Future<void> _handleTokenTimeout() async {
    final refreshed = await _refreshSession();
    if (refreshed == null && mounted) {
      await _signOut('Your session expired. Sign in again.');
    }
  }

  void _applySession(SignInSession session) {
    _refreshToken = session.refreshToken;
    _idToken = session.idToken;
    _scheduleTokenTimer(session.expiresAt);
    setState(() {
      _accessToken = session.accessToken;
      _expiresAt = session.expiresAt;
      if (session.status == AccountAccessStatus.active) {
        _entered = true;
        _pendingStatus = null;
        _roleLabel = session.role;
        _authMessage = null;
        if (_tabIndex > 3) _tabIndex = 0;
      } else {
        _entered = false;
        _pendingStatus = session.status;
        _roleLabel = null;
        _authMessage = null;
      }
    });
  }

  Future<String?> _refreshSession() async {
    final rt = _refreshToken;
    if (rt == null || rt.isEmpty || _refreshing) return null;
    _refreshing = true;
    try {
      final session = await account.refresh(rt, previousIdToken: _idToken);
      if (!mounted) return null;
      _applySession(session);
      return session.accessToken;
    } catch (_) {
      return null;
    } finally {
      _refreshing = false;
    }
  }

  Future<void> _liveSignIn() async {
    try {
      final session = await account.signIn();
      if (!mounted) return;
      _tabIndex = 0;
      _applySession(session);
    } on FlutterAppAuthUserCancelledException {
      if (mounted) setState(() => _authMessage = 'Sign-in cancelled.');
    } on SignInFailure catch (error) {
      if (mounted) setState(() => _authMessage = error.message);
    } catch (_) {
      if (mounted) {
        setState(() => _authMessage = 'Sign-in could not be completed.');
      }
    }
  }

  Future<void> _retryAccess() async {
    final token = _accessToken;
    final expiresAt = _expiresAt;
    if (token == null || expiresAt == null || _retrying) return;
    setState(() {
      _retrying = true;
      _authMessage = null;
    });
    try {
      final session = await account.checkAccess(
        token,
        expiresAt,
        refreshToken: _refreshToken,
        idToken: _idToken,
      );
      await account.sessionStore.save(session);
      if (!mounted) return;
      _applySession(session);
    } on SignInFailure catch (error) {
      if (!mounted) return;
      if (error.isAuthExpired) {
        final refreshed = await _refreshSession();
        if (refreshed == null && mounted) {
          await _signOut(error.message);
        }
      } else {
        setState(() => _authMessage = error.message);
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => _authMessage = 'Could not check account status. Try again.',
        );
      }
    } finally {
      if (mounted) setState(() => _retrying = false);
    }
  }

  Future<void> _signOut([String? message]) async {
    _expiryTimer?.cancel();
    if (mounted) Navigator.of(context).popUntil((route) => route.isFirst);
    await account.signOut();
    if (!mounted) return;
    setState(() {
      _entered = false;
      _pendingStatus = null;
      _accessToken = null;
      _refreshToken = null;
      _idToken = null;
      _expiresAt = null;
      _retrying = false;
      _refreshing = false;
      _roleLabel = null;
      _tabIndex = 0;
      _authMessage = message;
    });
  }

  void _openProfile() {
    final token = _accessToken;
    final role = _roleLabel;
    if (token == null || role == null) return;
    Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (ctx) => StudentProfileScreen(
          apiBaseUrl: apiBaseUrl,
          accessToken: token,
          roleLabel: role,
          showBackButton: true,
          onOpenDocuments: () {
            Navigator.of(ctx).pop();
            setState(() => _tabIndex = 3);
          },
          onRefreshToken: _refreshSession,
          onSignOut: () {
            Navigator.of(ctx).pop();
            _signOut('Signed out of ScholarDesk.');
          },
        ),
      ),
    );
  }

  @override
  void dispose() {
    _expiryTimer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    if (_restoring) {
      return const Scaffold(
        backgroundColor: AppColors.canvas,
        body: Center(
          child: CircularProgressIndicator(color: AppColors.primary),
        ),
      );
    }

    if (_pendingStatus != null) {
      final isDisabled = _pendingStatus == AccountAccessStatus.disabled;
      return AccountLayout(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Align(
              alignment: Alignment.centerLeft,
              child: TonalIconTile(
                icon: isDisabled
                    ? Icons.block_outlined
                    : Icons.hourglass_top_rounded,
                backgroundColor: isDisabled
                    ? AppColors.dangerSoft
                    : AppColors.warningSoft,
                iconColor: isDisabled ? AppColors.danger : AppColors.warning,
                size: 52,
                iconSize: 24,
                radius: 16,
              ),
            ),
            const SizedBox(height: 18),
            Text(
              isDisabled ? 'Account disabled' : 'Pending approval',
              style: const TextStyle(
                fontSize: 22,
                fontWeight: FontWeight.w700,
                letterSpacing: -0.5,
                color: AppColors.ink,
              ),
            ),
            const SizedBox(height: 8),
            Text(
              isDisabled
                  ? 'Your ScholarDesk access has been disabled by an administrator. Contact the Scholarship Section for help.'
                  : 'Your account is signed in, but an administrator has not assigned a ScholarDesk role yet.',
              style: const TextStyle(
                fontSize: 14,
                height: 1.45,
                color: AppColors.inkSecondary,
              ),
            ),
            if (_authMessage != null) ...[
              const SizedBox(height: 14),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 14,
                  vertical: 10,
                ),
                decoration: BoxDecoration(
                  color: AppColors.warningSoft,
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Text(
                  _authMessage!,
                  style: const TextStyle(
                    fontSize: 13,
                    color: AppColors.warning,
                    fontWeight: FontWeight.w500,
                  ),
                ),
              ),
            ],
            const SizedBox(height: 24),
            LoadingButton(
              label: 'Check status again',
              loading: _retrying,
              onPressed: _retryAccess,
            ),
            const SizedBox(height: 10),
            LoadingOutlinedButton(
              label: 'Sign out',
              icon: Icons.logout_rounded,
              onPressed: _retrying
                  ? null
                  : () => _signOut('Signed out of ScholarDesk.'),
            ),
          ],
        ),
      );
    }

    if (!_entered) {
      return SignInScreen(
        oidcConfigured: account.isConfigured,
        onLiveSignIn: _liveSignIn,
        statusMessage: _authMessage,
      );
    }

    if (_roleLabel == 'Student' && _accessToken != null) {
      final activeTab = _tabIndex.clamp(0, 3);
      return Scaffold(
        body: switch (activeTab) {
          0 => LiveHomeScreen(
            apiBaseUrl: apiBaseUrl,
            accessToken: _accessToken!,
            onOpenSchemes: () => setState(() => _tabIndex = 1),
            onOpenStatus: () => setState(() => _tabIndex = 2),
            onOpenDocuments: () => setState(() => _tabIndex = 3),
            onOpenProfile: _openProfile,
            onRefreshToken: _refreshSession,
            onSignOut: () => _signOut('Your session expired. Sign in again.'),
          ),
          1 => LiveSchemesScreen(
            apiBaseUrl: apiBaseUrl,
            accessToken: _accessToken!,
            onRefreshToken: _refreshSession,
            onOpenApplications: () => setState(() => _tabIndex = 2),
            onOpenDocuments: () => setState(() => _tabIndex = 3),
            onSignOut: () => _signOut('Your session expired. Sign in again.'),
          ),
          2 => LiveApplicationsScreen(
            apiBaseUrl: apiBaseUrl,
            accessToken: _accessToken!,
            onOpenSchemes: () => setState(() => _tabIndex = 1),
            onOpenDocuments: () => setState(() => _tabIndex = 3),
            onRefreshToken: _refreshSession,
            onSignOut: () => _signOut('Your session expired. Sign in again.'),
          ),
          _ => LiveDocumentsScreen(
            apiBaseUrl: apiBaseUrl,
            accessToken: _accessToken!,
            onRefreshToken: _refreshSession,
            onSignOut: () => _signOut('Your session expired. Sign in again.'),
          ),
        },
        bottomNavigationBar: Container(
          decoration: const BoxDecoration(
            color: AppColors.surface,
            border: Border(top: BorderSide(color: AppColors.divider)),
          ),
          child: SafeArea(
            top: false,
            child: SizedBox(
              height: 68,
              child: Row(
                children: [
                  Expanded(
                    child: _NavItem(
                      icon: Icons.home_outlined,
                      selectedIcon: Icons.home_rounded,
                      label: 'Home',
                      selected: activeTab == 0,
                      onTap: () => setState(() => _tabIndex = 0),
                    ),
                  ),
                  Expanded(
                    child: _NavItem(
                      icon: Icons.school_outlined,
                      selectedIcon: Icons.school_rounded,
                      label: 'Schemes',
                      selected: activeTab == 1,
                      onTap: () => setState(() => _tabIndex = 1),
                    ),
                  ),
                  Expanded(
                    child: _NavItem(
                      icon: Icons.assignment_outlined,
                      selectedIcon: Icons.assignment_rounded,
                      label: 'Status',
                      selected: activeTab == 2,
                      onTap: () => setState(() => _tabIndex = 2),
                    ),
                  ),
                  Expanded(
                    child: _NavItem(
                      icon: Icons.folder_outlined,
                      selectedIcon: Icons.folder_rounded,
                      label: 'Docs',
                      selected: activeTab == 3,
                      onTap: () => setState(() => _tabIndex = 3),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      );
    }

    return AccountLayout(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const Align(
            alignment: Alignment.centerLeft,
            child: TonalIconTile(
              icon: Icons.verified_user_outlined,
              backgroundColor: AppColors.successSoft,
              iconColor: AppColors.success,
              size: 52,
              iconSize: 24,
              radius: 16,
            ),
          ),
          const SizedBox(height: 18),
          const Text(
            'Signed in as',
            style: TextStyle(fontSize: 13, color: AppColors.inkMuted),
          ),
          const SizedBox(height: 2),
          Text(
            _roleLabel!,
            style: const TextStyle(
              fontSize: 24,
              fontWeight: FontWeight.w700,
              letterSpacing: -0.5,
              color: AppColors.ink,
            ),
          ),
          const SizedBox(height: 8),
          const Text(
            'Staff and administrator tools are available in the ScholarDesk web portal.',
            style: TextStyle(
              fontSize: 14,
              height: 1.45,
              color: AppColors.inkSecondary,
            ),
          ),
          const SizedBox(height: 24),
          LoadingOutlinedButton(
            label: 'Sign out',
            icon: Icons.logout_rounded,
            onPressed: () => _signOut('Signed out of ScholarDesk.'),
          ),
        ],
      ),
    );
  }
}

class _NavItem extends StatelessWidget {
  const _NavItem({
    required this.icon,
    required this.selectedIcon,
    required this.label,
    required this.selected,
    required this.onTap,
  });

  final IconData icon;
  final IconData selectedIcon;
  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final color = selected ? AppColors.cta : AppColors.inkMuted;
    return InkWell(
      onTap: onTap,
      child: Column(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(selected ? selectedIcon : icon, size: 24, color: color),
          const SizedBox(height: 4),
          Text(
            label,
            style: TextStyle(
              fontSize: 11.5,
              fontWeight: selected ? FontWeight.w600 : FontWeight.w500,
              color: color,
            ),
          ),
        ],
      ),
    );
  }
}
