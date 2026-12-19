<?php
// This file is part of Moodle - http://moodle.org/
//
// Moodle is free software: you can redistribute it and/or modify
// it under the terms of the GNU General Public License as published by
// the Free Software Foundation, either version 3 of the License, or
// (at your option) any later version.
//
// Moodle is distributed in the hope that it will be useful,
// but WITHOUT ANY WARRANTY; without even the implied warranty of
// MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE.  See the
// GNU General Public License for more details.
//
// You should have received a copy of the GNU General Public License
// along with Moodle.  If not, see <http://www.gnu.org/licenses/>.

/**
 * Upgrade CD ExamFocus while preserving all existing settings and incidents.
 *
 * @package    quizaccess_cdexamsave
 * @copyright  2026 Carlos Díaz Bueno
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 * @param int $oldversion Previous plugin build.
 * @return bool
 */
function xmldb_quizaccess_cdexamsave_upgrade(int $oldversion): bool {
    global $DB;
    $dbman = $DB->get_manager();

    if ($oldversion < 2026082300) {
        $configtable = new xmldb_table('quizaccess_cdexamsave');
        $configfields = [
            new xmldb_field('autopause', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '1', 'graceperiodms'),
            new xmldb_field('displaymode', XMLDB_TYPE_CHAR, '10', null, XMLDB_NOTNULL, null, 'both', 'autopause'),
            new xmldb_field('showprogress', XMLDB_TYPE_INTEGER, '1', null, XMLDB_NOTNULL, null, '1', 'displaymode'),
        ];
        foreach ($configfields as $field) {
            if (!$dbman->field_exists($configtable, $field)) {
                $dbman->add_field($configtable, $field);
            }
        }
        // Preserve the incident-only behaviour of quizzes configured before
        // Live Control. Teachers can opt in to automatic pause when editing.
        $DB->set_field_select('quizaccess_cdexamsave', 'autopause', 0, '1 = 1', []);

        $sessiontable = new xmldb_table('quizaccess_cdexamsave_sess');
        $sessionfields = [
            new xmldb_field('controlstate', XMLDB_TYPE_CHAR, '16', null, XMLDB_NOTNULL, null, 'active', 'lastheartbeat'),
            new xmldb_field('pausedat', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0', 'controlstate'),
            new xmldb_field('pausedseconds', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0', 'pausedat'),
            new xmldb_field('remainingseconds', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0', 'pausedseconds'),
            new xmldb_field('decisionby', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0', 'remainingseconds'),
            new xmldb_field('currentpage', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0', 'decisionby'),
            new xmldb_field('progress', XMLDB_TYPE_INTEGER, '3', null, XMLDB_NOTNULL, null, '0', 'currentpage'),
            new xmldb_field('questionlabel', XMLDB_TYPE_CHAR, '100', null, null, null, null, 'progress'),
        ];
        foreach ($sessionfields as $field) {
            if (!$dbman->field_exists($sessiontable, $field)) {
                $dbman->add_field($sessiontable, $field);
            }
        }

        $controltable = new xmldb_table('quizaccess_cdexamsave_ctl');
        $controltable->add_field('id', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, XMLDB_SEQUENCE);
        $controltable->add_field('quizid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL);
        $controltable->add_field('attemptid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL);
        $controltable->add_field('userid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL);
        $controltable->add_field('action', XMLDB_TYPE_CHAR, '20', null, XMLDB_NOTNULL);
        $controltable->add_field('reason', XMLDB_TYPE_CHAR, '32', null, XMLDB_NOTNULL, null, 'unknown');
        $controltable->add_field('actorid', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $controltable->add_field('timecreated', XMLDB_TYPE_INTEGER, '10', null, XMLDB_NOTNULL, null, '0');
        $controltable->add_key('primary', XMLDB_KEY_PRIMARY, ['id']);
        $controltable->add_key('quiz_fk', XMLDB_KEY_FOREIGN, ['quizid'], 'quiz', ['id']);
        $controltable->add_key('attempt_fk', XMLDB_KEY_FOREIGN, ['attemptid'], 'quiz_attempts', ['id']);
        $controltable->add_key('user_fk', XMLDB_KEY_FOREIGN, ['userid'], 'user', ['id']);
        $controltable->add_index('attempt_time_ix', XMLDB_INDEX_NOTUNIQUE, ['attemptid', 'timecreated']);
        $controltable->add_index('quiz_time_ix', XMLDB_INDEX_NOTUNIQUE, ['quizid', 'timecreated']);
        if (!$dbman->table_exists($controltable)) {
            $dbman->create_table($controltable);
        }

        upgrade_plugin_savepoint(true, 2026082300, 'quizaccess', 'cdexamsave');
    }
    if ($oldversion < 2026082301) {
        // Code-only maintenance update. The savepoint forces Moodle to
        // invalidate plugin caches and register the corrected AMD assets.
        upgrade_plugin_savepoint(true, 2026082301, 'quizaccess', 'cdexamsave');
    }
    if ($oldversion < 2026082302) {
        // Visual-density update. Register the new build so Moodle refreshes
        // cached styles after upgrading the plugin package.
        upgrade_plugin_savepoint(true, 2026082302, 'quizaccess', 'cdexamsave');
    }
    return true;
}
