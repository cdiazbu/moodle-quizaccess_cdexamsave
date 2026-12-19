// This file is part of Moodle - http://moodle.org/

/**
 * Near-real-time teacher report renderer.
 *
 * @module     quizaccess_cdexamsave/live_report
 * @copyright  2026 Carlos Díaz Bueno
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define(['core/ajax'], function(Ajax) {
    'use strict';

    var METHOD_NAME = 'quizaccess_cdexamsave_get_live_data';
    var CONTROL_METHOD = 'quizaccess_cdexamsave_control_attempt';

    /**
     * Create a cell with text-only content.
     *
     * @param {String|Number} value Cell value.
     * @param {String} className Optional class.
     * @return {HTMLTableCellElement}
     */
    function cell(value, className) {
        var element = document.createElement('td');
        element.textContent = value;
        if (className) {
            element.className = className;
        }
        return element;
    }

    /**
     * Add a one-cell empty-state row.
     *
     * @param {HTMLElement} body Table body.
     * @param {String} message Empty-state text.
     * @param {Number} columns Column count.
     */
    function emptyRow(body, message, columns) {
        var row = document.createElement('tr');
        var item = cell(message, 'text-center text-muted py-4');
        item.colSpan = columns;
        row.appendChild(item);
        body.appendChild(row);
    }

    /**
     * Create a configured report instance.
     *
     * @param {Object} config Report configuration.
     * @return {Object}
     */
    function createReport(config) {
        var paused = false;
        var busy = false;
        var forcedrefreshqueued = false;
        var timer = null;
        var firstSnapshot = true;
        var knownIncidentIds = {};
        var participants = [];
        var displaymode = 'both';
        var canmanage = false;
        var pendingaction = null;
        var elements = {
            state: document.getElementById('cdexamsave-live-state'),
            updated: document.getElementById('cdexamsave-updated'),
            refresh: document.getElementById('cdexamsave-refresh'),
            pause: document.getElementById('cdexamsave-pause'),
            notifications: document.getElementById('cdexamsave-notifications'),
            error: document.getElementById('cdexamsave-error'),
            search: document.getElementById('cdexamsave-search'),
            filter: document.getElementById('cdexamsave-filter'),
            participants: document.getElementById('cdexamsave-participants-body'),
            incidents: document.getElementById('cdexamsave-incidents-body'),
            active: document.getElementById('cdexamsave-count-active'),
            attention: document.getElementById('cdexamsave-count-attention'),
            review: document.getElementById('cdexamsave-count-review'),
            connected: document.getElementById('cdexamsave-count-connected'),
            totalincidents: document.getElementById('cdexamsave-count-incidents'),
            dialog: document.getElementById('cdexamsave-control-dialog'),
            dialogtitle: document.getElementById('cdexamsave-dialog-title'),
            dialogmessage: document.getElementById('cdexamsave-dialog-message'),
            dialogicon: document.getElementById('cdexamsave-dialog-icon'),
            dialogcancel: document.getElementById('cdexamsave-dialog-cancel'),
            dialogconfirm: document.getElementById('cdexamsave-dialog-confirm'),
            toast: document.getElementById('cdexamsave-toast')
        };

        /**
         * Create a report node with optional text.
         * @param {String} tag Element name.
         * @param {String} className CSS classes.
         * @param {String} text Plain text.
         * @returns {HTMLElement} Report element.
         */
        function makeElement(tag, className, text) {
            var node = document.createElement(tag);
            if (className) {
                node.className = className;
            }
            if (text !== undefined) {
                node.textContent = text;
            }
            return node;
        }

        /**
         * Format elapsed time for the participant card.
         * @param {Number} seconds Elapsed seconds.
         * @returns {String} Formatted duration.
         */
        function formatDuration(seconds) {
            var safe = Math.max(0, Number(seconds) || 0);
            var hours = Math.floor(safe / 3600);
            var minutes = Math.floor((safe % 3600) / 60);
            var secs = safe % 60;
            var base = String(minutes).padStart(2, '0') + ':' + String(secs).padStart(2, '0');
            return hours ? String(hours).padStart(2, '0') + ':' + base : base;
        }

        /**
         * Test one participant against client-side controls.
         *
         * @param {Object} participant Participant data.
         * @return {Boolean}
         */
        function isVisible(participant) {
            var query = elements.search.value.trim().toLocaleLowerCase();
            var filter = elements.filter.value;
            if (query && participant.fullname.toLocaleLowerCase().indexOf(query) === -1) {
                return false;
            }
            if (filter === 'review') {
                return participant.needsreview;
            }
            if (filter === 'attention') {
                return participant.focuslost;
            }
            if (filter === 'disconnected') {
                return participant.status === 'disconnected';
            }
            return true;
        }

        /**
         * Render participant rows safely using textContent.
         */
        function renderParticipants() {
            var visible = participants.filter(isVisible);
            elements.participants.textContent = '';
            if (!visible.length) {
                elements.participants.appendChild(makeElement(
                    'div', 'cdexamsave-empty',
                    participants.length ? config.strings.noFilteredAttempts : config.strings.noAttempts
                ));
                return;
            }
            visible.forEach(function(participant) {
                var pausedattempt = participant.controlstate === 'paused';
                var card = makeElement('article', 'cdexamsave-person cdexamsave-person-' + participant.status);
                card.dataset.attemptid = participant.attemptid;
                if (pausedattempt) {
                    card.classList.add('is-paused');
                    var alertbar = makeElement('div', 'cdexamsave-person-alert', config.strings.attentionDecision);
                    alertbar.prepend(makeElement('span', '', '!'));
                    card.appendChild(alertbar);
                }

                var top = makeElement('div', 'cdexamsave-person-top');
                var identity = makeElement('div', 'cdexamsave-person-identity');
                if (displaymode !== 'name') {
                    var avatar = makeElement('div', 'cdexamsave-avatar');
                    var image = document.createElement('img');
                    image.src = participant.pictureurl;
                    image.alt = '';
                    avatar.appendChild(image);
                    avatar.appendChild(makeElement('i'));
                    identity.appendChild(avatar);
                }
                var copy = makeElement('div', 'cdexamsave-person-copy');
                var name = makeElement('h4', displaymode === 'photo' ? 'sr-only' : '', participant.fullname);
                var status = makeElement('span', 'cdexamsave-status cdexamsave-status-' + participant.status,
                    participant.statustext);
                copy.appendChild(name);
                copy.appendChild(status);
                identity.appendChild(copy);
                top.appendChild(identity);

                var progress = makeElement('div', 'cdexamsave-progress');
                if (participant.progress < 0) {
                    progress.textContent = '—';
                } else {
                    progress.style.setProperty('--cd-progress', participant.progress);
                    progress.appendChild(makeElement('span', '', participant.progress + '%'));
                }
                top.appendChild(progress);
                card.appendChild(top);

                var details = makeElement('div', 'cdexamsave-person-details');
                var parttext = config.strings.page + ' ' + participant.currentpage;
                if (participant.questionlabel) {
                    parttext += ' · ' + participant.questionlabel;
                }
                [
                    [config.strings.currentPart, parttext],
                    [config.strings.activeTime, formatDuration(participant.elapsed)],
                    [config.strings.incidents || 'Incidents', participant.incidentcount],
                    [config.strings.lastSignal || 'Last signal', participant.lastheartbeattext]
                ].forEach(function(item) {
                    var detail = makeElement('div');
                    detail.appendChild(makeElement('span', '', item[0]));
                    detail.appendChild(makeElement('strong', '', item[1]));
                    details.appendChild(detail);
                });
                card.appendChild(details);

                if (canmanage && pausedattempt) {
                    var actions = makeElement('div', 'cdexamsave-person-actions');
                    var resume = makeElement('button', 'btn btn-primary', '▶ ' + config.strings.resumeAttempt);
                    resume.type = 'button';
                    resume.dataset.control = 'resume';
                    var terminate = makeElement('button', 'btn btn-outline-danger', '■ ' + config.strings.terminateAttempt);
                    terminate.type = 'button';
                    terminate.dataset.control = 'terminate';
                    actions.appendChild(resume);
                    actions.appendChild(terminate);
                    card.appendChild(actions);
                }
                elements.participants.appendChild(card);
            });
        }

        /**
         * Open the decision dialog.
         * @param {HTMLElement} button Selected action.
         */
        function openControlDialog(button) {
            var card = button.closest('[data-attemptid]');
            var attemptid = Number(card.dataset.attemptid);
            var participant = participants.find(function(item) {
                return Number(item.attemptid) === attemptid;
            });
            if (!participant) {
                return;
            }
            var action = button.dataset.control;
            pendingaction = {attemptid: attemptid, action: action};
            var terminate = action === 'terminate';
            elements.dialogtitle.textContent = terminate ? config.strings.terminateAttempt : config.strings.resumeAttempt;
            elements.dialogmessage.textContent = participant.fullname + '. ' +
                (terminate ? config.strings.terminateConfirm : config.strings.resumeConfirm);
            elements.dialogicon.textContent = terminate ? '■' : '▶';
            elements.dialogconfirm.textContent = terminate ? config.strings.terminateAttempt : config.strings.resumeAttempt;
            elements.dialogconfirm.className = 'btn ' + (terminate ? 'btn-danger' : 'btn-primary');
            elements.dialog.hidden = false;
            elements.dialogconfirm.focus();
        }

        /**
         * Dismiss the decision dialog.
         */
        function closeControlDialog() {
            elements.dialog.hidden = true;
            pendingaction = null;
        }

        /**
         * Send the confirmed teacher decision.
         */
        function confirmControl() {
            if (!pendingaction) {
                return;
            }
            var action = pendingaction;
            elements.dialogconfirm.disabled = true;
            Ajax.call([{methodname: CONTROL_METHOD, args: action}])[0].then(function() {
                closeControlDialog();
                elements.toast.textContent = config.strings.statusUpdated;
                elements.toast.hidden = false;
                window.setTimeout(function() {
                    elements.toast.hidden = true;
                }, 2500);
                return load(true);
            }).catch(function(error) {
                var message = error && error.message ? error.message : config.strings.controlError;
                elements.dialogmessage.textContent = message;
                elements.error.textContent = message;
                elements.error.classList.remove('d-none');
                return null;
            }).finally(function() {
                elements.dialogconfirm.disabled = false;
            });
        }

        /**
         * Render incident rows safely using textContent.
         *
         * @param {Array} incidents Incident data.
         */
        function renderIncidents(incidents) {
            elements.incidents.textContent = '';
            if (!incidents.length) {
                emptyRow(elements.incidents, config.strings.noIncidents, 6);
                return;
            }
            incidents.forEach(function(incident) {
                var row = document.createElement('tr');
                if (incident.active) {
                    row.className = 'cdexamsave-incident-active';
                }
                row.appendChild(cell(incident.fullname, 'font-weight-bold'));
                row.appendChild(cell(incident.attempt));
                row.appendChild(cell(incident.startedtext));
                row.appendChild(cell(incident.endedtext, incident.active ? 'text-danger font-weight-bold' : ''));
                row.appendChild(cell(incident.durationtext));
                row.appendChild(cell(incident.reasontext));
                elements.incidents.appendChild(row);
            });
        }

        /**
         * Notify the teacher about incidents first seen after the initial
         * snapshot. Permission is requested only from an explicit button.
         *
         * @param {Array} incidents Incident data.
         */
        function notifyNewIncidents(incidents) {
            incidents.forEach(function(incident) {
                var key = String(incident.id);
                if (!firstSnapshot && !knownIncidentIds[key] && window.Notification &&
                        window.Notification.permission === 'granted') {
                    var body = config.strings.notificationBody
                        .replace('{$student}', function() {
                            return incident.fullname;
                        })
                        .replace('{$reason}', function() {
                            return incident.reasontext;
                        });
                    var notification = new window.Notification(config.strings.notificationTitle, {body: body});
                    notification.onclick = function() {
                        window.focus();
                        notification.close();
                    };
                }
                knownIncidentIds[key] = true;
            });
            firstSnapshot = false;
        }

        /**
         * Apply one complete server payload.
         *
         * @param {Object} data Live data.
         */
        function render(data) {
            elements.active.textContent = data.summary.activeAttempts;
            elements.attention.textContent = data.summary.attentionNow;
            elements.review.textContent = data.summary.needsReview;
            elements.connected.textContent = data.summary.connectedAttempts;
            elements.totalincidents.textContent = data.summary.totalIncidents;
            elements.updated.textContent = config.strings.lastUpdated.replace('{$a}', data.serverTimeText);
            participants = data.participants || [];
            displaymode = data.displaymode || 'both';
            canmanage = data.canmanage;
            renderParticipants();
            notifyNewIncidents(data.incidents || []);
            renderIncidents(data.incidents || []);
        }

        /**
         * Schedule the next automatic request.
         *
         * @param {Number} delay Delay in milliseconds.
         */
        function schedule(delay) {
            window.clearTimeout(timer);
            if (!paused) {
                timer = window.setTimeout(load, delay);
            }
        }

        /**
         * Fetch one live snapshot through Moodle's AJAX external-service API.
         *
         * @param {Boolean} force Ignore a manually paused report refresh.
         * @return {Promise}
         */
        function load(force) {
            force = Boolean(force);
            if (busy) {
                forcedrefreshqueued = forcedrefreshqueued || force;
                return Promise.resolve();
            }
            if ((!force && paused) || document.visibilityState === 'hidden') {
                schedule(config.refreshMs);
                return Promise.resolve();
            }
            busy = true;
            return Ajax.call([{
                methodname: METHOD_NAME,
                args: {
                    cmid: config.cmId,
                    groupid: config.groupId
                }
            }])[0].then(function(data) {
                elements.error.classList.add('d-none');
                elements.error.textContent = '';
                render(data);
                schedule(config.refreshMs);
                return null;
            }).catch(function() {
                elements.error.textContent = config.strings.pollError;
                elements.error.classList.remove('d-none');
                schedule(Math.max(config.refreshMs * 2, 5000));
                return null;
            }).finally(function() {
                busy = false;
                if (forcedrefreshqueued) {
                    forcedrefreshqueued = false;
                    load(true);
                }
            });
        }

        /**
         * Toggle automatic polling.
         */
        function togglePause() {
            paused = !paused;
            elements.state.textContent = paused ? config.strings.paused : config.strings.live;
            elements.state.classList.toggle('cdexamsave-live-paused', paused);
            elements.pause.textContent = paused ? config.strings.resume : config.strings.pause;
            if (paused) {
                window.clearTimeout(timer);
            } else {
                load(true);
            }
        }

        /**
         * Ask for browser notification permission after a teacher action.
         */
        function enableNotifications() {
            if (!window.Notification) {
                elements.notifications.classList.add('d-none');
                return;
            }
            window.Notification.requestPermission().then(function(permission) {
                elements.notifications.textContent = permission === 'granted' ?
                    config.strings.notificationsEnabled : config.strings.notificationsDenied;
                elements.notifications.disabled = true;
                return null;
            }).catch(function() {
                elements.notifications.textContent = config.strings.notificationsDenied;
                elements.notifications.disabled = true;
                return null;
            });
        }

        /**
         * Bind controls and load the first snapshot.
         */
        function start() {
            elements.refresh.addEventListener('click', function() {
                load(true).catch(function() {
                    return null;
                });
            });
            elements.pause.addEventListener('click', togglePause);
            elements.search.addEventListener('input', renderParticipants);
            elements.filter.addEventListener('change', renderParticipants);
            elements.participants.addEventListener('click', function(event) {
                var button = event.target.closest('[data-control]');
                if (button) {
                    openControlDialog(button);
                }
            });
            elements.dialogcancel.addEventListener('click', closeControlDialog);
            elements.dialogconfirm.addEventListener('click', confirmControl);
            elements.dialog.addEventListener('click', function(event) {
                if (event.target === elements.dialog) {
                    closeControlDialog();
                }
            });
            document.addEventListener('keydown', function(event) {
                if (event.key === 'Escape' && !elements.dialog.hidden) {
                    closeControlDialog();
                }
            });
            if (window.Notification) {
                elements.notifications.addEventListener('click', enableNotifications);
                if (window.Notification.permission === 'granted') {
                    elements.notifications.textContent = config.strings.notificationsEnabled;
                    elements.notifications.disabled = true;
                } else if (window.Notification.permission === 'denied') {
                    elements.notifications.textContent = config.strings.notificationsDenied;
                    elements.notifications.disabled = true;
                }
            } else {
                elements.notifications.classList.add('d-none');
            }
            document.addEventListener('visibilitychange', function() {
                if (document.visibilityState === 'visible' && !paused) {
                    load();
                }
            });
            load();
        }

        return {start: start};
    }

    return {
        /**
         * Entry point called by Moodle.
         *
         * @param {Object} config Server-supplied configuration.
         */
        init: function(config) {
            if (!config || !config.cmId) {
                return;
            }
            createReport(config).start();
        }
    };
});
