/* ==========================================================================
   Open World Driving Simulator - Firebase Auth
   Wrap firebase.auth(). Anonymous + email/password auth.
   Attached to window.Game.FirebaseAuth
   ========================================================================== */

(function () {
  'use strict';

  if (!window.Game) window.Game = {};

  // ------------------------------------------------------------------ CONFIG
  // Replace every PLACEHOLDER value with your real Firebase project credentials.
  // Get them from: Firebase Console -> Project settings -> General -> Your apps -> Config
  const firebaseConfig = {
    apiKey: 'PLACEHOLDER',
    authDomain: 'PLACEHOLDER.firebaseapp.com',
    projectId: 'PLACEHOLDER',
    storageBucket: 'PLACEHOLDER.appspot.com',
    messagingSenderId: 'PLACEHOLDER',
    appId: 'PLACEHOLDER',
  };

  /**
   * FirebaseAuth - anonymous + email/password auth wrapper.
   */
  window.Game.FirebaseAuth = {
    user: null, // { uid, displayName }
    auth: null,
    initialized: false,
    firebaseReady: false,

    // Callback fired on auth state changes
    onAuthStateChanged: null,

    /**
     * Initialize the Firebase app + auth (call once).
     */
    init: function () {
      if (this.initialized) return;
      this.initialized = true;

      if (window.firebase && typeof window.firebase.initializeApp === 'function') {
        try {
          window.firebase.initializeApp(firebaseConfig);
          this.auth = window.firebase.auth();
          this.firebaseReady = true;
          this._listenAuth();
          console.log('[FirebaseAuth] Firebase initialized');
        } catch (e) {
          console.warn('[FirebaseAuth] Firebase init failed, running offline.', e);
          this.firebaseReady = false;
        }
      } else {
        console.warn('[FirebaseAuth] firebase SDK not loaded, running offline.');
      }
    },

    /**
     * Listen to Firebase auth state changes.
     * @private
     */
    _listenAuth: function () {
      var self = this;
      if (!this.auth) return;
      this.auth.onAuthStateChanged(function (firebaseUser) {
        self.user = firebaseUser
          ? {
              uid: firebaseUser.uid,
              displayName: firebaseUser.displayName || firebaseUser.email || 'Player',
            }
          : null;
        if (typeof self.onAuthStateChanged === 'function') {
          self.onAuthStateChanged(self.user);
        }
      });
    },

    /**
     * Get the current user.
     * @returns {Object|null} { uid, displayName }
     */
    getCurrentUser: function () {
      return this.user;
    },

    /**
     * Sign in anonymously (fallback when email/password unavailable).
     * @returns {Promise<Object>}
     */
    signInAnonymously: function () {
      var self = this;
      return new Promise(function (resolve, reject) {
        if (!self.firebaseReady) {
          reject(new Error('Firebase not configured'));
          return;
        }
        self.auth.signInAnonymously().then(function (cred) {
          self.user = { uid: cred.user.uid, displayName: 'Anonymous' };
          resolve(self.user);
        }).catch(reject);
      });
    },

    /**
     * Sign in with email and password.
     * @param {string} email
     * @param {string} password
     * @returns {Promise<Object>}
     */
    signIn: function (email, password) {
      var self = this;
      return new Promise(function (resolve, reject) {
        if (!self.firebaseReady) {
          reject(new Error('Firebase not configured'));
          return;
        }
        self.auth.signInWithEmailAndPassword(email, password).then(function (cred) {
          self.user = { uid: cred.user.uid, displayName: cred.user.displayName || email };
          resolve(self.user);
        }).catch(reject);
      });
    },

    /**
     * Register with email and password.
     * @param {string} email
     * @param {string} password
     * @returns {Promise<Object>}
     */
    register: function (email, password) {
      var self = this;
      return new Promise(function (resolve, reject) {
        if (!self.firebaseReady) {
          reject(new Error('Firebase not configured'));
          return;
        }
        self.auth.createUserWithEmailAndPassword(email, password).then(function (cred) {
          self.user = { uid: cred.user.uid, displayName: email };
          resolve(self.user);
        }).catch(reject);
      });
    },

    /**
     * Sign out.
     * @returns {Promise<void>}
     */
    signOut: function () {
      var self = this;
      return new Promise(function (resolve, reject) {
        if (!self.firebaseReady) {
          self.user = null;
          resolve();
          return;
        }
        self.auth.signOut().then(function () {
          self.user = null;
          resolve();
        }).catch(reject);
      });
    },

    /**
     * Check if a user is currently signed in.
     * @returns {boolean}
     */
    isAuthenticated: function () {
      return !!this.user;
    },
  };

  // Auto-init when firebase becomes available (script may load after this file)
  if (window.firebase && typeof window.firebase.initializeApp === 'function') {
    window.Game.FirebaseAuth.init();
  } else {
    window.addEventListener('firebase-ready', function () {
      window.Game.FirebaseAuth.init();
    });
  }
})();
