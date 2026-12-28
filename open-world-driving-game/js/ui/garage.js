/* ==========================================================================
   Open World Driving Simulator - Garage
   Vehicle list, buy/sell, customization, equip.
   Attached to window.Game.Garage
   ========================================================================== */

(function () {
  'use strict';

  if (!window.Game) window.Game = {};

  // Read catalog from the global VehicleCatalog (provided by other subagents)
  function getCatalog() {
    if (window.Game.VehicleCatalog && typeof window.Game.VehicleCatalog.list === 'function') {
      return window.Game.VehicleCatalog.list();
    }
    // Fallback default catalog if VehicleCatalog isn't wired yet
    return [
      { id: 'sedan-stock', name: 'City Sedan', price: 0, class: 'Sedan', paint: '#3b82f6' },
      { id: 'coupe-sport', name: 'Sport Coupe', price: 22000, class: 'Coupe', paint: '#ef4444' },
      { id: 'muscle-classic', name: 'Muscle Classic', price: 35000, class: 'Muscle', paint: '#f59e0b' },
      { id: 'hatch-hot', name: 'Hot Hatch', price: 18000, class: 'Hatchback', paint: '#10b981' },
      { id: 'suv-offroad', name: 'Off-Road SUV', price: 42000, class: 'SUV', paint: '#8b5cf6' },
    ];
  }

  /**
   * Garage - vehicle management and customization.
   */
  window.Game.Garage = {
    element: null,
    listElement: null,
    previewElement: null,

    vehicles: [], // catalog + ownership merged
    selectedId: null,
    selectedVehicle: null,

    // Customization tabs
    tabs: ['paint', 'rims', 'spoiler', 'bodykit', 'suspension', 'performance'],
    activeTab: 'paint',

    // Callbacks
    onVehicleSelect: null,
    onVehicleBuy: null,
    onVehicleSell: null,
    onEquip: null,
    onClose: null,

    /**
     * Initialize garage (call once DOM ready).
     * @param {Object} opts
     */
    init: function (opts) {
      opts = opts || {};
      this.element = document.getElementById('garage-panel');
      this.listElement = document.getElementById('garage-list');
      this.previewElement = document.getElementById('garage-preview');
      this._bindTabs();
      this._bindActionButtons();
      this.refresh();
    },

    /**
     * Open the garage panel.
     */
    open: function () {
      this.refresh();
      if (this.element) {
        this.element.classList.add('visible');
        this.element.classList.remove('hidden');
        this.element.style.display = 'flex';
      }
      if (this.selectedId) {
        this.selectVehicle(this.selectedId);
      } else if (this.vehicles.length) {
        this.selectVehicle(this.vehicles[0].id);
      }
    },

    /**
     * Close the garage panel.
     */
    close: function () {
      if (this.element) {
        this.element.classList.remove('visible');
        this.element.classList.add('hidden');
        this.element.style.display = 'none';
      }
      if (typeof this.onClose === 'function') this.onClose();
    },

    /**
     * Refresh vehicle list from catalog + progression/economy.
     */
    refresh: function () {
      var catalog = getCatalog();
      var owned = (window.Game.Progression && window.Game.Progression.ownedVehicleIds)
        ? window.Game.Progression.ownedVehicleIds.slice()
        : [];
      var current = (window.Game.Progression && window.Game.Progression.currentVehicleId) || null;
      var cash = (window.Game.Economy && typeof window.Game.Economy.getCash === 'function')
        ? window.Game.Economy.getCash()
        : 0;

      this.vehicles = catalog.map(function (v) {
        var ownedFlag = owned.indexOf(v.id) !== -1 || v.price === 0;
        return {
          id: v.id,
          name: v.name,
          price: v.price || 0,
          class: v.class || '',
          owned: ownedFlag,
          equipped: v.id === current,
          paint: v.paint || '#3b82f6',
          affordable: cash >= (v.price || 0),
        };
      });

      this._renderList();
      this._renderPreview();
    },

    /**
     * Select a vehicle to preview.
     * @param {string} id
     */
    selectVehicle: function (id) {
      this.selectedId = id;
      this.selectedVehicle = this.vehicles.find(function (v) { return v.id === id; }) || null;
      this._renderList();
      this._renderPreview();
      if (typeof this.onVehicleSelect === 'function') {
        this.onVehicleSelect(this.selectedVehicle);
      }
    },

    /**
     * Buy the selected vehicle (deducts cash via Economy).
     * @returns {boolean}
     */
    buySelected: function () {
      if (!this.selectedVehicle || this.selectedVehicle.owned) return false;
      if (!window.Game.Economy || typeof window.Game.Economy.spend !== 'function') return false;
      var price = this.selectedVehicle.price || 0;
      if (!window.Game.Economy.spend(price)) return false;
      this.selectedVehicle.owned = true;
      this.selectedVehicle.affordable = true;
      if (window.Game.Progression && typeof window.Game.Progression.unlockVehicle === 'function') {
        window.Game.Progression.unlockVehicle(this.selectedVehicle.id);
      }
      if (typeof this.onVehicleBuy === 'function') {
        this.onVehicleBuy(this.selectedVehicle);
      }
      this.refresh();
      return true;
    },

    /**
     * Sell the selected vehicle.
     * @returns {boolean}
     */
    sellSelected: function () {
      if (!this.selectedVehicle || !this.selectedVehicle.owned || this.selectedVehicle.equipped) return false;
      var price = this.selectedVehicle.price || 0;
      var sellPrice = Math.round(price * 0.6);
      if (window.Game.Economy && typeof window.Game.Economy.addCash === 'function') {
        window.Game.Economy.addCash(sellPrice);
      }
      this.selectedVehicle.owned = false;
      this.selectedVehicle.affordable = false;
      if (typeof this.onVehicleSell === 'function') {
        this.onVehicleSell(this.selectedVehicle, sellPrice);
      }
      this.refresh();
      return true;
    },

    /**
     * Equip (set current) the selected vehicle.
     * @returns {boolean}
     */
    equipSelected: function () {
      if (!this.selectedVehicle || !this.selectedVehicle.owned) return false;
      if (window.Game.Progression && typeof window.Game.Progression.setCurrentVehicle === 'function') {
        window.Game.Progression.setCurrentVehicle(this.selectedVehicle.id);
      }
      this.vehicles.forEach(function (v) {
        v.equipped = (v.id === this.selectedVehicle.id);
      }, this);
      if (typeof this.onEquip === 'function') {
        this.onEquip(this.selectedVehicle);
      }
      this._renderList();
      this._renderPreview();
      return true;
    },

    /**
     * Apply a customization via the global Customization module.
     * @param {string} part
     * @param {any} value
     */
    customize: function (part, value) {
      if (!this.selectedVehicle) return;
      this.selectedVehicle[part] = value;
      if (window.Game.Customization && typeof window.Game.Customization.apply === 'function') {
        window.Game.Customization.apply(this.selectedVehicle.id, part, value);
      }
      this._renderPreview();
    },

    /**
     * Set active customization tab.
     * @param {string} tab
     */
    setTab: function (tab) {
      if (this.tabs.indexOf(tab) !== -1) {
        this.activeTab = tab;
        this._renderPreview();
      }
    },

    /* ---------------- rendering ---------------- */

    _bindTabs: function () {
      var self = this;
      this.tabs.forEach(function (tab) {
        var btn = document.getElementById('garage-tab-' + tab);
        if (btn) {
          btn.addEventListener('click', function () { self.setTab(tab); });
        }
      });
    },

    _bindActionButtons: function () {
      var self = this;
      var btnBuy = document.getElementById('garage-btn-buy');
      var btnSell = document.getElementById('garage-btn-sell');
      var btnEquip = document.getElementById('garage-btn-equip');
      var btnClose = document.getElementById('garage-btn-close');
      if (btnBuy) btnBuy.addEventListener('click', function () { self.buySelected(); });
      if (btnSell) btnSell.addEventListener('click', function () { self.sellSelected(); });
      if (btnEquip) btnEquip.addEventListener('click', function () { self.equipSelected(); });
      if (btnClose) btnClose.addEventListener('click', function () { self.close(); });
    },

    _renderList: function () {
      if (!this.listElement) return;
      this.listElement.innerHTML = '';
      var self = this;
      this.vehicles.forEach(function (v) {
        var card = document.createElement('div');
        var cls = 'vehicle-card';
        if (v.id === self.selectedId) cls += ' selected';
        if (v.equipped) cls += ' equipped';
        card.className = cls;
        card.innerHTML =
          '<div class="thumb" style="background:' + v.paint + '"></div>' +
          '<div class="info">' +
          '<div class="name">' + self._escape(v.name) + '</div>' +
          (v.owned
            ? '<div class="owned">Owned' + (v.equipped ? ' \u00b7 Equipped' : '') + '</div>'
            : '<div class="price">$' + v.price + (v.affordable ? '' : ' locked') + '</div>') +
          '</div>';
        card.addEventListener('click', function () { self.selectVehicle(v.id); });
        self.listElement.appendChild(card);
      });
    },

    _renderPreview: function () {
      if (!this.previewElement) return;
      var v = this.selectedVehicle;
      if (!v) {
        this.previewElement.innerHTML = '<div style="color:#9aa3b2">Select a vehicle</div>';
        return;
      }
      this.previewElement.innerHTML =
        '<div style="width:120px;height:70px;border:1px solid #1f2a44;border-radius:8px;background:' +
        v.paint + ';margin:0 auto 12px;"></div>' +
        '<div style="text-align:center;color:#e8eaf6">' +
        '<div style="font-weight:700;font-size:16px">' + this._escape(v.name) + '</div>' +
        '<div style="font-size:12px;color:#9aa3b2">' + v.class + '</div>' +
        '<div style="font-size:12px;color:#9aa3b2;margin-top:4px">Tab: ' + this.activeTab + '</div>' +
        '</div>';
    },

    _escape: function (text) {
      var div = document.createElement('div');
      div.textContent = text;
      return div.innerHTML;
    },
  };
})();
