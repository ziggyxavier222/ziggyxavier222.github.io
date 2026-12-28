/* ==========================================================================
   Open World Driving Simulator - Minimap
   Canvas-based rotating minimap: player icon center, heading arrow,
   nearby traffic icons, checkpoint markers, dealership markers.
   Attached to window.Game.Minimap
   ========================================================================== */

(function () {
  'use strict';

  if (!window.Game) window.Game = {};

  // Minimap config
  var RANGE = 350; // world units shown across the map

  /**
   * Minimap - canvas-based rotating minimap.
   */
  window.Game.Minimap = {
    canvas: null,
    ctx: null,
    size: 180,

    // Data sources
    player: null,
    vehicles: [],
    checkpoints: [],
    dealerships: [],

    /**
     * Initialize minimap (call once DOM ready).
     */
    init: function () {
      this.canvas = document.getElementById('minimap');
      if (this.canvas) {
        this.ctx = this.canvas.getContext('2d');
        this.resize();
      }
    },

    /**
     * Set data sources.
     * @param {Object} player
     * @param {Array} vehicles
     * @param {Array} checkpoints
     * @param {Array} dealerships
     */
    setData: function (player, vehicles, checkpoints, dealerships) {
      this.player = player;
      this.vehicles = vehicles || [];
      this.checkpoints = checkpoints || [];
      this.dealerships = dealerships || [];
    },

    /**
     * Resize canvas to match its CSS size.
     */
    resize: function () {
      if (!this.canvas) return;
      this.size = this.canvas.clientWidth || 180;
      this.canvas.width = this.size;
      this.canvas.height = this.size;
    },

    /**
     * Draw the minimap frame.
     * @param {Object} player
     * @param {Array} vehicles
     * @param {Array} checkpoints
     */
    draw: function (player, vehicles, checkpoints) {
      if (player) this.player = player;
      if (vehicles) this.vehicles = vehicles;
      if (checkpoints) this.checkpoints = checkpoints;

      if (!this.ctx || !this.player) return;

      var ctx = this.ctx;
      var s = this.size;
      var cx = s / 2;
      var cy = s / 2;

      // Clear
      ctx.clearRect(0, 0, s, s);

      // Base circle
      ctx.beginPath();
      ctx.arc(cx, cy, s / 2 - 2, 0, Math.PI * 2);
      ctx.fillStyle = '#07080c';
      ctx.fill();
      ctx.strokeStyle = '#1f2a44';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Player heading (yaw around Y axis)
      var heading = 0;
      if (this.player.rotation && this.player.rotation.y !== undefined) {
        heading = this.player.rotation.y;
      } else if (this.player.heading !== undefined) {
        heading = this.player.heading;
      }

      var range = RANGE;
      var scale = (s / 2) / range;
      var px = this.player.position ? this.player.position.x : 0;
      var pz = this.player.position ? this.player.position.z : 0;

      /**
       * Draw a world-space point on the rotating minimap.
       * @private
       */
      var drawDot = function (wx, wz, color, radius, label) {
        var dx = wx - px;
        var dz = wz - pz;
        // Rotate into player-relative space so "up" is player heading
        var cos = Math.cos(-heading);
        var sin = Math.sin(-heading);
        var rx = dx * cos - dz * sin;
        var rz = dx * sin + dz * cos;
        var sx = cx + rx * scale;
        var sy = cy + rz * scale;
        if (sx < -24 || sx > s + 24 || sy < -24 || sy > s + 24) return;
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(sx, sy, radius, 0, Math.PI * 2);
        ctx.fill();
        if (label) {
          ctx.fillStyle = '#e8eaf6';
          ctx.font = '10px system-ui';
          ctx.fillText(label, sx + radius + 2, sy + 4);
        }
      };

      // Heading indicator ring + north tick at top
      ctx.strokeStyle = 'rgba(59, 130, 246, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, s / 2 - 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy - (s / 2 - 14));
      ctx.lineTo(cx, cy - (s / 2 - 6));
      ctx.stroke();

      // Player heading arrow (center), rotated with player
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(heading);
      ctx.fillStyle = '#3b82f6';
      ctx.beginPath();
      ctx.moveTo(0, -12);
      ctx.lineTo(6, 6);
      ctx.lineTo(2, 6);
      ctx.lineTo(2, 14);
      ctx.lineTo(-2, 14);
      ctx.lineTo(-2, 6);
      ctx.lineTo(-6, 6);
      ctx.closePath();
      ctx.fill();
      ctx.restore();

      // Dealerships
      (this.dealerships || []).forEach(function (d) {
        var wx = d.x !== undefined ? d.x : (d.position && d.position.x);
        var wz = d.z !== undefined ? d.z : (d.position && d.position.z);
        drawDot(wx, wz, '#10b981', 5, d.name ? 'D' : '');
      });

      // Checkpoints
      (this.checkpoints || []).forEach(function (cp) {
        drawDot(cp.x, cp.z, '#f59e0b', 4);
      });

      // Traffic / other vehicles
      (this.vehicles || []).forEach(function (v) {
        if (v === this.player) return;
        var vx = v.position ? v.position.x : (v.x !== undefined ? v.x : null);
        var vz = v.position ? v.position.z : (v.z !== undefined ? v.z : null);
        if (vx === null || vz === null) return;
        drawDot(vx, vz, '#ef4444', 3.5);
      }, this);
    },
  };
})();
