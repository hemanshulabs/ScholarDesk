package com.scholardesk.mobile

import android.app.Activity
import android.app.Application
import android.content.Intent
import android.os.Bundle
import android.widget.Toast
import net.openid.appauth.AuthorizationManagementActivity

// AppAuth's response intent is valid only while its original activity exists.
// An old browser tab can deliver a callback after cancellation or process death.
class ScholarDeskApplication : Application(), Application.ActivityLifecycleCallbacks {
    private var authorization: AuthorizationManagementActivity? = null

    override fun onCreate() {
        super.onCreate()
        registerActivityLifecycleCallbacks(this)
    }

    override fun onActivityCreated(activity: Activity, state: Bundle?) {
        if (activity is AuthorizationManagementActivity) authorization = activity
    }

    override fun onActivityDestroyed(activity: Activity) {
        if (authorization === activity) authorization = null
    }

    fun hasPendingSignIn(): Boolean =
        authorization?.let { !it.isFinishing && !it.isDestroyed } == true

    override fun onActivityStarted(activity: Activity) = Unit
    override fun onActivityResumed(activity: Activity) = Unit
    override fun onActivityPaused(activity: Activity) = Unit
    override fun onActivityStopped(activity: Activity) = Unit
    override fun onActivitySaveInstanceState(activity: Activity, state: Bundle) = Unit
}

class SignInCallbackActivity : Activity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        val uri = intent.data
        if (intent.action == Intent.ACTION_VIEW && uri != null &&
            uri.scheme == "https" && uri.authority == "scholardesk-api.scholardesk.workers.dev" &&
            uri.path == "/oauthredirect" && !uri.getQueryParameter("state").isNullOrBlank() &&
            (uri.getQueryParameter("code") != null || uri.getQueryParameter("error") != null)
        ) {
            if ((application as ScholarDeskApplication).hasPendingSignIn()) {
                startActivity(AuthorizationManagementActivity.createResponseHandlingIntent(this, uri))
            } else {
                Toast.makeText(this, "This sign-in has ended. Please start again.", Toast.LENGTH_LONG).show()
                startActivity(Intent(this, MainActivity::class.java).addFlags(
                    Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                ))
            }
        }
        finish()
    }
}
