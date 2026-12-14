#!/bin/bash
# Installs this folder as an Omarchy shell plugin.
#
#   ./install.sh          copies it to ~/.config/omarchy/plugins/<id>/ (recommended)
#   ./install.sh --link   symlinks it — see the warning below
#
# Nothing to move if the repository already sits in place: the script then just
# (re)declares the plugin to the shell.
#
# The symlink is fine to try things out, but the shell watches
# ~/.config/omarchy/plugins without following links, so a code change will not
# be reloaded on its own. To develop, keep the repository directly inside the
# plugins folder.

set -euo pipefail

id="mdespeuilles.dock"
source_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
target="$HOME/.config/omarchy/plugins/$id"
mode="${1:---copy}"

if [[ $source_dir == "$(cd -- "$HOME/.config/omarchy/plugins" 2>/dev/null && pwd -P)/$id" ]]; then
  echo "Already installed in place: $target"
else
  mkdir -p "$(dirname -- "$target")"

  if [[ -e $target || -L $target ]]; then
    echo "Replacing the existing $target"
    rm -rf -- "$target"
  fi

  case "$mode" in
    --copy) cp -r "$source_dir" "$target" ;;
    --link) ln -s "$source_dir" "$target" ;;
    *) echo "Usage: install.sh [--copy|--link]" >&2; exit 1 ;;
  esac
  echo "Installed $id ($mode)."
fi

omarchy-shell shell rescanPlugins >/dev/null 2>&1 || true
omarchy plugin enable "$id" || true

# Omarchy 4.6 ships a dock of its own (omarchy.dock). Two docks on the same
# edge make no sense, so turn the built-in one off; on Omarchy 4.0-4.5 it does
# not exist and this is a no-op. `omarchy plugin enable omarchy.dock` brings it
# back.
if omarchy-shell shell setPluginEnabled omarchy.dock false 2>/dev/null | grep -qx ok; then
  echo "Disabled the built-in Omarchy dock (omarchy.dock)."
fi

# Omarchy 4.6's Super + M parks a window on special:minimized for the dock to
# bring back, but only while Omarchy's dock setting is not "off": without a
# dock there would be nowhere to bring it back from. This dock brings it back,
# so the setting goes to "always", which is what this dock does anyway.
if command -v omarchy-dock >/dev/null 2>&1 && [[ $(omarchy-dock visibility 2>/dev/null) == off ]]; then
  if omarchy-dock visibility always >/dev/null 2>&1; then
    echo "Set Omarchy's dock visibility to always, so Super + M minimizes to this dock."
  fi
fi

echo
echo "Reserved strip along the bottom edge. If it does not show up yet:"
echo "  omarchy restart shell"
echo
echo "Updating? The shell keeps the dock loaded and does not swap in new code"
echo "on its own, even with omarchy-shell shell reloadPlugins. Restart it:"
echo "  omarchy restart shell"
