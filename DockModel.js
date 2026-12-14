// Pure model helpers for the dock. Nothing here touches QML or the shell, so
// the merge rules can be read — and tested — on their own.

// Desktop ids reach us from three places that disagree about the suffix: the
// config file, DesktopEntries, and Hyprland app ids. Strip it once here.
function normalizeId(value) {
  var s = String(value || "").trim()
  if (s.length > 8 && s.slice(-8) === ".desktop") s = s.slice(0, -8)
  return s
}

// Grouping key. Hyprland reports "Brave-browser" where the desktop entry says
// "brave-browser", so the key is case-folded even though the id we display is
// not.
function matchKey(value) {
  return normalizeId(value).toLowerCase()
}

// The dock row: every pinned app in the user's order, then every running app
// that is not pinned, alphabetically. `running` is a map of matchKey ->
// { id, name, icon, toplevels }; `entryFor` resolves a pinned id to its
// desktop entry so a pinned app that is not running still has a name and icon.
function buildItems(pinnedIds, running, entryFor) {
  var items = []
  var seen = {}

  for (var i = 0; i < pinnedIds.length; i++) {
    var id = normalizeId(pinnedIds[i])
    if (id.length === 0) continue
    var key = id.toLowerCase()
    if (seen[key] === true) continue
    seen[key] = true

    var group = running[key] || null
    var entry = entryFor ? entryFor(id) : null
    items.push({
      id: id,
      key: key,
      pinned: true,
      name: (entry && entry.name) || (group && group.name) || id,
      icon: (entry && entry.icon) || (group && group.icon) || "",
      toplevels: group ? group.toplevels : []
    })
  }

  var keys = []
  for (var k in running)
    if (seen[k] !== true) keys.push(k)
  keys.sort()

  for (var j = 0; j < keys.length; j++) {
    var g = running[keys[j]]
    items.push({
      id: g.id,
      key: keys[j],
      pinned: false,
      name: g.name,
      icon: g.icon,
      toplevels: g.toplevels
    })
  }

  return items
}

// Index of the first unpinned item, so the dock can draw a separator there.
// -1 when the two groups do not both exist and no separator is wanted.
function separatorIndex(items) {
  for (var i = 0; i < items.length; i++)
    if (items[i].pinned !== true) return i > 0 ? i : -1
  return -1
}

// A web app's window is named "<browser>-<address>": Chromium writes
// chrome-app.hey.com__-Default, Brave brave-app.hey.com__-Default. Omarchy's
// launchers declare the chrome- form as StartupWMClass whatever the browser,
// so the browser part is left out of the comparison. Returns the address part,
// "app.hey.com__-Default", or "" for an id that is no web app's.
function webAppAddress(windowClass) {
  var id = String(windowClass || "")
  var dash = id.indexOf("-")
  var hostEnd = id.indexOf("__")
  if (dash <= 0 || hostEnd <= dash + 1) return ""
  return id.slice(dash + 1)
}

// The desktop entry a web app's window belongs to. The entry naming the same
// address wins; failing that, one on the same host claims it, for a window
// opened further into the app (a compose window, a meeting) than the address
// the launcher names. Entries are { id, startupClass }.
function webAppEntryId(appId, entries) {
  var address = webAppAddress(appId)
  if (!address) return ""
  var host = address.slice(0, address.indexOf("__") + 2)
  var list = entries || []
  var sameHost = ""
  for (var i = 0; i < list.length; i++) {
    var other = webAppAddress(list[i].startupClass)
    if (!other) continue
    if (other === address) return list[i].id
    if (!sameHost && other.indexOf(host) === 0) sameHost = list[i].id
  }
  return sameHost
}

// A terminal app's window carries the app id its launcher handed the terminal,
// which no desktop entry names as its class. The entry passing that app id
// claims it, and so does a terminal entry for the command Omarchy's TUI
// launcher named it after (org.omarchy.nvim for nvim). Entries are
// { id, execString, command, runInTerminal }.
function claimingEntryId(appId, entries) {
  var id = String(appId || "")
  if (!id) return ""
  var list = entries || []
  var flag = "--app-id=" + id
  for (var i = 0; i < list.length; i++) {
    var words = String(list[i].execString || "").split(/\s+/)
    if (words.indexOf(flag) >= 0) return list[i].id
  }
  if (id.indexOf("org.omarchy.") !== 0) return ""
  var command = id.slice("org.omarchy.".length)
  for (var j = 0; j < list.length; j++) {
    var program = String((list[j].command || [])[0] || "")
    if (list[j].runInTerminal && program.slice(program.lastIndexOf("/") + 1) === command) return list[j].id
  }
  return ""
}

// Which of an app's windows a left click brings forward, ranked the way
// Omarchy's own dock ranks them: one on the workspace in front of the user,
// then one minimized to the dock (the dock is the only way back to it), then
// one elsewhere. Clicking again walks on from the focused one. Each window is
// { minimized, workspaceId, activated }; returns an index, or -1 for none.
function pickWindow(windows, workspaceId) {
  var list = windows || []
  if (list.length === 0) return -1

  function rank(window) {
    if (window.minimized) return 1
    return window.workspaceId === workspaceId ? 0 : 2
  }

  var order = list.map(function (window, index) { return index })
  order.sort(function (a, b) { return rank(list[a]) - rank(list[b]) || a - b })

  for (var i = 0; i < order.length; i++) {
    if (list[order[i]].activated) return order[(i + 1) % order.length]
  }
  return order[0]
}

// The dots under an app: filled for its windows on screen, hollow for those
// minimized to the dock, three at most and the filled ones first.
function indicatorDots(windowCount, minimizedCount) {
  var minimized = Math.max(0, Math.min(minimizedCount, windowCount))
  var shown = Math.min(windowCount - minimized, 3)
  var hollow = Math.min(3 - shown, minimized)
  var dots = []
  for (var i = 0; i < shown; i++) dots.push(false)
  for (var j = 0; j < hollow; j++) dots.push(true)
  return dots
}

function withPin(pinned, id) {
  var key = matchKey(id)
  var out = []
  for (var i = 0; i < pinned.length; i++) {
    if (matchKey(pinned[i]) === key) return pinned.slice()
    out.push(pinned[i])
  }
  out.push(normalizeId(id))
  return out
}

function withoutPin(pinned, id) {
  var key = matchKey(id)
  var out = []
  for (var i = 0; i < pinned.length; i++)
    if (matchKey(pinned[i]) !== key) out.push(pinned[i])
  return out
}

function isPinned(pinned, id) {
  var key = matchKey(id)
  for (var i = 0; i < pinned.length; i++)
    if (matchKey(pinned[i]) === key) return true
  return false
}

// The pinned ids in the order they are drawn, which is the order a drag
// manipulates. Rebuilding the list from what is on screen rather than indexing
// into the config keeps a duplicate or an unresolvable entry — both of which
// buildItems drops — from shifting the drop by one.
function pinnedOrder(items) {
  var out = []
  for (var i = 0; i < items.length; i++)
    if (items[i].pinned === true) out.push(items[i].id)
  return out
}

// Move one entry, clamping the destination rather than refusing it: the drag
// hands us wherever the icon was let go.
function moveEntry(list, from, to) {
  var out = list.slice()
  if (from < 0 || from >= out.length) return out
  var moved = out.splice(from, 1)[0]
  out.splice(Math.max(0, Math.min(out.length, to)), 0, moved)
  return out
}

// Parse ~/.config/omarchy/dock.json, tolerating an absent or malformed file:
// a dock that renders empty is recoverable, one that fails to load is not.
function parseConfig(raw, defaults) {
  var out = {
    pinned: defaults.pinned.slice(),
    iconSize: defaults.iconSize,
    showAppsButton: defaults.showAppsButton !== false
  }
  var data = null
  try {
    data = JSON.parse(String(raw || ""))
  } catch (e) {
    return out
  }
  if (!data || typeof data !== "object") return out

  if (Array.isArray(data.pinned)) {
    var pinned = []
    for (var i = 0; i < data.pinned.length; i++) {
      var id = normalizeId(data.pinned[i])
      if (id.length > 0) pinned.push(id)
    }
    out.pinned = pinned
  }

  var size = Number(data.iconSize)
  if (isFinite(size) && size >= 16 && size <= 96) out.iconSize = Math.round(size)

  if (typeof data.showAppsButton === "boolean") out.showAppsButton = data.showAppsButton

  return out
}
