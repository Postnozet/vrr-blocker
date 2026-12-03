import Adw from 'gi://Adw';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

export default class VrrBlockerPrefs extends ExtensionPreferences {

    fillPreferencesWindow(window) {
        const settings = this.getSettings();
        const prefsWindow = new Adw.PreferencesPage();

        // Settings
        const settingsGroup = new Adw.PreferencesGroup({
            title: "Blacklisted Apps"
        });

        const addRow = new Adw.EntryRow({
            title: "Add WM_CLASS…"
        });
        addRow.add_css_class("monospace");

        const addButton = new Gtk.Button({
            icon_name: "list-add-symbolic",
            valign: Gtk.Align.CENTER,
            tooltip_text: "Add"
        });
        addButton.add_css_class("flat");
        addRow.add_suffix(addButton);

        const addEntry = () => {
            const value = addRow.get_text().trim();
            if (value.length === 0)
                return;

            const current = settings.get_strv('blacklist');
            if (current.includes(value)) {
                addRow.set_text('');
                return;
            }

            settings.set_strv('blacklist', [...current, value]);
            addRow.set_text('');
            updateList();
        };

        addButton.connect('clicked', addEntry);
        addRow.connect('entry-activated', addEntry);

        const itemRows = [];

        const updateList = () => {
            for (const row of itemRows)
                settingsGroup.remove(row);
            itemRows.length = 0;

            for (const value of settings.get_strv('blacklist')) {
                const row = new Adw.ActionRow({
                    title: value
                });
                row.add_css_class("monospace");

                const removeButton = new Gtk.Button({
                    icon_name: "list-remove-symbolic",
                    valign: Gtk.Align.CENTER,
                    tooltip_text: "Remove"
                });
                removeButton.add_css_class("flat");
                removeButton.connect('clicked', () => {
                    const updated = settings.get_strv('blacklist').filter(v => v !== value);
                    settings.set_strv('blacklist', updated);
                    updateList();
                });
                row.add_suffix(removeButton);

                settingsGroup.add(row);
                itemRows.push(row);
            }
        };
        

        // Import / Export
        const showToast = (message) => {
            if (typeof window.add_toast === 'function')
                window.add_toast(new Adw.Toast({title: message, timeout: 3}));
        };

        const isDismissed = (error) =>
            error.matches?.(Gtk.DialogError, Gtk.DialogError.DISMISSED) ||
            error.matches?.(Gtk.DialogError, Gtk.DialogError.CANCELLED);

        const makeJsonDialog = (title) => {
            const filter = new Gtk.FileFilter();
            filter.set_name("JSON files");
            filter.add_mime_type("application/json");
            filter.add_pattern("*.json");

            const filters = new Gio.ListStore({item_type: Gtk.FileFilter});
            filters.append(filter);

            return new Gtk.FileDialog({
                title,
                filters,
                default_filter: filter
            });
        };

        const exportList = () => {
            const dialog = makeJsonDialog("Export blacklist");
            dialog.set_initial_name("vrr-blacklist.json");

            dialog.save(window, null, (self, result) => {
                try {
                    const file = self.save_finish(result);
                    const json = JSON.stringify(settings.get_strv('blacklist'), null, 2) + "\n";
                    file.replace_contents(
                        new TextEncoder().encode(json), null, false,
                        Gio.FileCreateFlags.REPLACE_DESTINATION, null);
                    showToast("List exported");
                } catch (e) {
                    if (!isDismissed(e)) {
                        console.debug(`[VRR Blocker] Export failed: ${e.message}`);
                        showToast("Export failed");
                    }
                }
            });
        };

        const importList = () => {
            const dialog = makeJsonDialog("Import blacklist");

            dialog.open(window, null, (self, result) => {
                try {
                    const file = self.open_finish(result);
                    const [, contents] = file.load_contents(null);
                    const data = JSON.parse(new TextDecoder().decode(contents));

                    const list = Array.isArray(data) ? data : data?.blacklist;
                    if (!Array.isArray(list))
                        throw new Error("Unsupported JSON structure");

                    const current = settings.get_strv('blacklist');
                    const known = new Set(current);
                    const added = [];
                    for (const item of list) {
                        if (typeof item !== 'string')
                            continue;
                        const value = item.trim();
                        if (value.length === 0 || known.has(value))
                            continue;
                        known.add(value);
                        added.push(value);
                    }

                    settings.set_strv('blacklist', [...current, ...added]);
                    updateList();
                    showToast(added.length > 0
                        ? `Imported ${added.length} new item${added.length === 1 ? '' : 's'}`
                        : "Nothing new to import");
                } catch (e) {
                    if (!isDismissed(e)) {
                        console.debug(`[VRR Blocker] Import failed: ${e.message}`);
                        showToast("Import failed");
                    }
                }
            });
        };

        const importButton = new Gtk.Button({
            label: "Import",
            tooltip_text: "Import list from a JSON file",
            valign: Gtk.Align.CENTER
        });
        importButton.add_css_class("suggested-action");
        importButton.connect('clicked', importList);

        const exportButton = new Gtk.Button({
            label: "Export",
            tooltip_text: "Export list to a JSON file",
            valign: Gtk.Align.CENTER
        });
        exportButton.connect('clicked', exportList);

        // Add Import / Export buttons
        const buttonBox = new Gtk.Box({orientation: Gtk.Orientation.HORIZONTAL, spacing: 6});
        buttonBox.append(importButton);
        buttonBox.append(exportButton);
        settingsGroup.set_header_suffix(buttonBox);

        // Help
        const helpGroup = new Adw.PreferencesGroup({
            title: "How to Check the WM_CLASS"
        });
        const step1 = new Gtk.Label({
            label: "1. Press <b>Alt + F2</b> and enter the command <tt><b>lg</b></tt>.",
            use_markup: true,
            xalign: 0,
            wrap: true
        });
        const step2 = new Gtk.Label({
            label: "2. Click the <b>Windows</b> tab.",
            use_markup: true,
            xalign: 0,
            wrap: true
        });
        const step3 = new Gtk.Label({
            label: "3. Find the desired app and check its <b>wmclass</b> value.",
            use_markup: true,
            xalign: 0,
            wrap: true
        });
        
        // Examples
        const examplesGroup = new Adw.PreferencesGroup({
            title: "Examples"
        });
        const examples = new Gtk.Label({
            label: "<tt>firefox, google-chrome, mpv, steam_app_1926680, org.gnome.Showtime</tt>",
            use_markup: true,
            xalign: 0,
            wrap: true,
            selectable: true
        });
        
        // Note
        const noteGroup = new Adw.PreferencesGroup({
            title: "Note"
        });
        const note = new Gtk.Label({
            label: "This extension does not directly control VRR, but it disables unredirect fullscreen " +
            "and keeps the compositor active for blacklisted apps, " +
            "so VRR will not trigger.",
            use_markup: true,
            xalign: 0,
            wrap: true,
        });

        settingsGroup.add(addRow);
        updateList();

        helpGroup.add(step1);
        helpGroup.add(step2);
        helpGroup.add(step3);
        examplesGroup.add(examples);
        noteGroup.add(note);

        prefsWindow.add(settingsGroup);
        prefsWindow.add(helpGroup);
        prefsWindow.add(examplesGroup);
        prefsWindow.add(noteGroup);

        window.add(prefsWindow);
    }
}
