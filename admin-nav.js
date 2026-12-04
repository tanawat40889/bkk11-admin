(function () {
  "use strict";
  try { const th = localStorage.getItem("bkk11-theme"); if (th === "light" || th === "dark") document.documentElement.dataset.theme = th; } catch (e) {}
  const show = (id, on) => { const a = document.getElementById(id); if (a) a.hidden = !on; };
  addEventListener("DOMContentLoaded", () => {
    const header = document.querySelector("header.top");
    if (header && window.ResizeObserver) new ResizeObserver(() => document.documentElement.style.setProperty("--top-h", header.offsetHeight + "px")).observe(header);
  });
  const DEVICE_KEY = "bkk11-device-id";
  const deviceId = () => {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) { id = crypto.randomUUID(); localStorage.setItem(DEVICE_KEY, id); }
    return id;
  };
  window.AdminNav = {
    seen(rpc) {
      try { Promise.resolve(rpc("device_seen", { p_device: deviceId() })).catch(() => {}); } catch (e) {}
    },
    async resolve(rpc) {
      this.seen(rpc);
      const [lead, me] = await Promise.all([rpc("is_ymd_rwp_leader").catch(() => false), rpc("access_my").catch(() => null)]);
      const leader = lead === true;
      const manager = !!me && (me.owner === true || (Array.isArray(me.features) && me.features.includes("access")));
      show("open-forms", leader);
      show("open-areas", leader);
      show("open-access", leader || manager);
      return { leader, manager };
    }
  };
})();
