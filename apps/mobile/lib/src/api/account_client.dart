import 'dart:convert';

import 'package:flutter_appauth/flutter_appauth.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;

enum AccountAccessStatus { active, pending, disabled }

class SignInSession {
  const SignInSession({
    required this.status,
    required this.accessToken,
    required this.expiresAt,
    this.refreshToken,
    this.idToken,
    this.role,
  });

  final AccountAccessStatus status;
  final String accessToken;
  final DateTime expiresAt;
  final String? refreshToken;
  final String? idToken;
  final String? role;

  Map<String, dynamic> toJson() => {
    'status': status.name,
    'accessToken': accessToken,
    'expiresAt': expiresAt.toUtc().toIso8601String(),
    'refreshToken': refreshToken,
    'idToken': idToken,
    'role': role,
  };

  static SignInSession? fromJson(Map<String, dynamic> json) {
    final accessToken = json['accessToken'];
    final expiresRaw = json['expiresAt'];
    final statusRaw = json['status'];
    if (accessToken is! String || accessToken.isEmpty || expiresRaw is! String) {
      return null;
    }
    final expiresAt = DateTime.tryParse(expiresRaw)?.toLocal();
    if (expiresAt == null) return null;
    final status = switch (statusRaw) {
      'active' => AccountAccessStatus.active,
      'disabled' => AccountAccessStatus.disabled,
      _ => AccountAccessStatus.pending,
    };
    return SignInSession(
      status: status,
      accessToken: accessToken,
      expiresAt: expiresAt,
      refreshToken: json['refreshToken'] is String ? json['refreshToken'] as String : null,
      idToken: json['idToken'] is String ? json['idToken'] as String : null,
      role: json['role'] is String ? json['role'] as String : null,
    );
  }
}

class SessionStore {
  const SessionStore();

  static const _storageKey = 'scholardesk_session_v1';
  static const _storage = FlutterSecureStorage(
    aOptions: AndroidOptions(resetOnError: true),
  );

  Future<void> save(SignInSession session) async {
    await _storage.write(key: _storageKey, value: jsonEncode(session.toJson()));
  }

  Future<SignInSession?> load() async {
    try {
      final raw = await _storage.read(key: _storageKey);
      if (raw == null || raw.isEmpty) return null;
      final decoded = jsonDecode(raw);
      if (decoded is! Map<String, dynamic>) {
        await clear();
        return null;
      }
      final parsed = SignInSession.fromJson(decoded);
      if (parsed == null) await clear();
      return parsed;
    } catch (_) {
      await clear();
      return null;
    }
  }

  Future<void> clear() async {
    try {
      await _storage.delete(key: _storageKey);
    } catch (_) {}
  }
}

class AccountClient {
  const AccountClient(this.apiOrigin, {this.sessionStore = const SessionStore()});

  final String apiOrigin;
  final SessionStore sessionStore;

  static const issuer = String.fromEnvironment(
    'OIDC_ISSUER',
    defaultValue:
        'https://ep-blue-field-bn81ighl.neonauth.c-10.us-east-2.aws.neon.tech/neondb/auth',
  );
  static const clientId = String.fromEnvironment(
    'OIDC_CLIENT_ID',
    defaultValue: 'STQrRTBJLvMoXIYNGTctxgPhtmKNJahE',
  );
  static const resource = String.fromEnvironment(
    'OIDC_RESOURCE',
    defaultValue: 'https://scholardesk.example/api',
  );
  static const discoveryUrl = String.fromEnvironment('OIDC_DISCOVERY_URL');
  static const scope = String.fromEnvironment(
    'OIDC_SCOPE',
    defaultValue: 'openid offline_access',
  );
  static const callback = String.fromEnvironment(
    'OIDC_REDIRECT_URI',
    defaultValue:
        'https://scholardesk-api.scholardesk.workers.dev/oauthredirect',
  );

  bool get isConfigured =>
      _isHttps(issuer) &&
      _isHttps(apiOrigin) &&
      _isHttps(resource) &&
      _isHttps(callback) &&
      (discoveryUrl.isEmpty || _isHttps(discoveryUrl)) &&
      clientId.isNotEmpty;

  bool _isHttps(String value) {
    final uri = Uri.tryParse(value);
    return uri != null &&
        uri.scheme == 'https' &&
        uri.host.isNotEmpty &&
        uri.userInfo.isEmpty &&
        !uri.hasFragment;
  }

  Future<SignInSession> signIn() async {
    const appAuth = FlutterAppAuth();
    final grant = await appAuth.authorize(
      AuthorizationRequest(
        clientId,
        callback,
        issuer: discoveryUrl.isEmpty ? issuer : null,
        discoveryUrl: discoveryUrl.isEmpty ? null : discoveryUrl,
        additionalParameters: {'resource': resource},
        scopes: scope
            .split(RegExp(r'\s+'))
            .where((item) => item.isNotEmpty)
            .toList(),
      ),
    );
    final code = grant.authorizationCode;
    final verifier = grant.codeVerifier;
    if (code == null || code.isEmpty || verifier == null || verifier.isEmpty) {
      throw const SignInFailure('Sign-in was interrupted. Try again.');
    }
    // Android AppAuth's combined exchange omits the resource at the token endpoint.
    final result = await appAuth.token(
      TokenRequest(
        clientId,
        callback,
        issuer: discoveryUrl.isEmpty ? issuer : null,
        discoveryUrl: discoveryUrl.isEmpty ? null : discoveryUrl,
        authorizationCode: code,
        codeVerifier: verifier,
        nonce: grant.nonce,
        additionalParameters: {'resource': resource},
      ),
    );
    final token = result.accessToken;
    final expiresAt = result.accessTokenExpirationDateTime;
    if (token == null || token.isEmpty || expiresAt == null) {
      throw const SignInFailure(
        'The identity provider returned an incomplete session.',
      );
    }
    if (!expiresAt.isAfter(DateTime.now())) {
      throw const SignInFailure('The sign-in session has expired.');
    }
    final session = await checkAccess(
      token,
      expiresAt,
      refreshToken: result.refreshToken,
      idToken: result.idToken,
    );
    await sessionStore.save(session);
    return session;
  }

  Future<SignInSession> refresh(
    String refreshToken, {
    String? previousIdToken,
  }) async {
    const appAuth = FlutterAppAuth();
    final result = await appAuth.token(
      TokenRequest(
        clientId,
        callback,
        issuer: discoveryUrl.isEmpty ? issuer : null,
        discoveryUrl: discoveryUrl.isEmpty ? null : discoveryUrl,
        grantType: 'refresh_token',
        refreshToken: refreshToken,
        additionalParameters: {'resource': resource},
      ),
    );
    final token = result.accessToken;
    final expiresAt = result.accessTokenExpirationDateTime;
    if (token == null || token.isEmpty || expiresAt == null || !expiresAt.isAfter(DateTime.now())) {
      await sessionStore.clear();
      throw const SignInFailure('Your session expired. Sign in again.');
    }
    final session = await checkAccess(
      token,
      expiresAt,
      refreshToken: result.refreshToken ?? refreshToken,
      idToken: result.idToken ?? previousIdToken,
    );
    await sessionStore.save(session);
    return session;
  }

  Future<SignInSession?> restoreSession() async {
    if (!isConfigured) return null;
    final stored = await sessionStore.load();
    if (stored == null) return null;

    final needsRefresh = stored.expiresAt
        .difference(DateTime.now())
        .inSeconds <= 60;
    if (needsRefresh) {
      if (stored.refreshToken == null || stored.refreshToken!.isEmpty) {
        await sessionStore.clear();
        return null;
      }
      try {
        return await refresh(
          stored.refreshToken!,
          previousIdToken: stored.idToken,
        );
      } catch (_) {
        await sessionStore.clear();
        return null;
      }
    }

    try {
      final verified = await checkAccess(
        stored.accessToken,
        stored.expiresAt,
        refreshToken: stored.refreshToken,
        idToken: stored.idToken,
      );
      await sessionStore.save(verified);
      return verified;
    } on SignInFailure catch (err) {
      if (err.isAuthExpired && stored.refreshToken != null && stored.refreshToken!.isNotEmpty) {
        try {
          return await refresh(
            stored.refreshToken!,
            previousIdToken: stored.idToken,
          );
        } catch (_) {
          await sessionStore.clear();
          return null;
        }
      }
      if (err.isAuthExpired) {
        await sessionStore.clear();
        return null;
      }
      // Transient network/server failure — keep stored session so user can retry.
      return stored;
    } catch (_) {
      return stored;
    }
  }

  Future<void> signOut() async {
    await sessionStore.clear();
  }

  Future<SignInSession> checkAccess(
    String token,
    DateTime expiresAt, {
    String? refreshToken,
    String? idToken,
  }) async {
    if (!expiresAt.isAfter(DateTime.now())) {
      throw const SignInFailure(
        'Your session expired. Sign in again.',
        isAuthExpired: true,
      );
    }
    final request = http.Request('GET', Uri.parse(apiOrigin).resolve('/api/me'))
      ..followRedirects = false
      ..headers['Authorization'] = 'Bearer $token';
    final client = http.Client();
    final http.Response response;
    try {
      response = await client
          .send(request)
          .then(http.Response.fromStream)
          .timeout(const Duration(seconds: 8));
    } finally {
      client.close();
    }
    if (response.statusCode == 401) {
      throw const SignInFailure(
        'Your session expired. Sign in again.',
        isAuthExpired: true,
      );
    }
    if (response.statusCode == 403) {
      String? accountStatus;
      try {
        final errBody = jsonDecode(response.body);
        if (errBody is Map<String, dynamic> && errBody['status'] is String) {
          accountStatus = errBody['status'] as String;
        }
      } catch (_) {}
      return SignInSession(
        status: accountStatus == 'disabled'
            ? AccountAccessStatus.disabled
            : AccountAccessStatus.pending,
        accessToken: token,
        expiresAt: expiresAt,
        refreshToken: refreshToken,
        idToken: idToken,
      );
    }
    if (response.statusCode != 200) {
      throw const SignInFailure('ScholarDesk could not verify this sign-in.');
    }
    final body = jsonDecode(response.body);
    final role = body is Map<String, dynamic> ? body['role'] : null;
    final roleLabel = switch (role) {
      'student' => 'Student',
      'verifier' => 'Scholarship verifier',
      'hod' => 'Approving authority',
      'admin' => 'Administrator',
      _ => throw const SignInFailure('ScholarDesk returned an unknown role.'),
    };
    return SignInSession(
      status: AccountAccessStatus.active,
      accessToken: token,
      expiresAt: expiresAt,
      refreshToken: refreshToken,
      idToken: idToken,
      role: roleLabel,
    );
  }
}

class SignInFailure implements Exception {
  const SignInFailure(this.message, {this.isAuthExpired = false});
  final String message;
  final bool isAuthExpired;
}
