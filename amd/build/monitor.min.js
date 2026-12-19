// This file is part of Moodle - http://moodle.org/

/**
 * Browser-side focus monitor for active quiz attempts.
 *
 * @module     quizaccess_cdexamsave/monitor
 * @copyright  2026 Carlos Díaz Bueno
 * @license    http://www.gnu.org/copyleft/gpl.html GNU GPL v3 or later
 */
define(['core/ajax'], function(Ajax) {
    'use strict';

    var MAX_QUEUE_ITEMS = 100;
    var MAX_QUEUE_AGE_MS = 24 * 60 * 60 * 1000;
    var METHOD_NAME = 'quizaccess_cdexamsave_record_signal';

    /**
     * Generate a standards-compliant random UUID v4.
     *
     * @return {String}
     */
    function uuid() {
        if (window.crypto && typeof window.crypto.randomUUID === 'function') {
            return window.crypto.randomUUID();
        }
        var bytes = new Uint8Array(16);
        window.crypto.getRandomValues(bytes);
        bytes[6] = (bytes[6] % 16) + 64;
        bytes[8] = (bytes[8] % 64) + 128;
        return Array.from(bytes, function(byte) {
            return byte.toString(16).padStart(2, '0');
        }).join('').replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
    }

    /**
     * Create a configured monitor instance.
     *
     * @param {Object} config Server-supplied configuration.
     * @return {Object}
     */
    function createMonitor(config) {
        var pagesessionid = uuid();
        var queuekey = 'quizaccess_cdexamsave_queue_v1';
        var endpoint = M.cfg.wwwroot + '/lib/ajax/service.php?sesskey=' +
            encodeURIComponent(M.cfg.sesskey) + '&info=' + METHOD_NAME;
        var currentloss = null;
        var intentionalnavigation = false;
        var heartbeattimer = null;
        var heartbeatcallback = null;
        var pausedbyteacher = false;

        /**
         * Schedule exactly one state heartbeat.
         * @param {Number} delay Delay in milliseconds.
         */
        function scheduleHeartbeat(delay) {
            if (!heartbeatcallback) {
                return;
            }
            window.clearTimeout(heartbeattimer);
            heartbeattimer = window.setTimeout(heartbeatcallback, delay);
        }

        /** Return bounded progress information from Moodle's question navigation. */
        function getProgress() {
            var buttons = Array.from(document.querySelectorAll('.qnbutton'));
            var pageinput = document.querySelector('input[name="thispage"]');
            var page = pageinput ? parseInt(pageinput.value, 10) || 0 : 0;
            var completed = buttons.filter(function(button) {
                return button.classList.contains('complete') || button.classList.contains('answersaved') ||
                    button.classList.contains('correct') || button.classList.contains('incorrect');
            }).length;
            var current = document.querySelector('.qnbutton.thispage, .qnbutton[aria-current="page"]');
            return {
                page: page,
                progress: buttons.length ? Math.min(100, Math.round(completed / buttons.length * 100)) : 0,
                questionlabel: current ? current.textContent.trim().replace(/\s+/g, ' ').slice(0, 100) : ''
            };
        }

        /**
         * Read the bounded retry queue.
         *
         * @return {Array}
         */
        function readQueue() {
            try {
                var value = JSON.parse(localStorage.getItem(queuekey) || '[]');
                return Array.isArray(value) ? value : [];
            } catch (error) {
                return [];
            }
        }

        /**
         * Persist the retry queue without interrupting the attempt if storage
         * is disabled by the browser.
         *
         * @param {Array} queue Queue items.
         */
        function writeQueue(queue) {
            try {
                localStorage.setItem(queuekey, JSON.stringify(queue.slice(-MAX_QUEUE_ITEMS)));
            } catch (error) {
                // Monitoring still works online when storage is unavailable.
            }
        }

        /**
         * Queue a failed network payload.
         *
         * @param {Object} payload Collector payload.
         */
        function enqueue(payload) {
            var queue = readQueue();
            queue.push({payload: payload, queuedat: Date.now(), attempts: 0});
            writeQueue(queue);
        }

        /**
         * Add common identity fields to a collector message.
         *
         * @param {Object} payload Signal-specific values.
         * @return {Object}
         */
        function completePayload(payload) {
            var progress = getProgress();
            return Object.assign({
                attemptid: config.attemptId,
                cmid: config.cmId,
                pagesessionid: pagesessionid,
                clienttime: Math.floor(Date.now() / 1000),
                page: progress.page,
                progress: progress.progress,
                questionlabel: progress.questionlabel
            }, payload);
        }

        /**
         * Send one signal through Moodle's AJAX external-service API. Beacon
         * transport is retained for page lifecycle events so a tab closure is
         * less likely to lose the final signal.
         *
         * @param {Object} payload Complete collector payload.
         * @param {Boolean} beacon Prefer sendBeacon for page lifecycle events.
         * @param {Boolean} queueonfailure Whether to persist on failure.
         * @return {Promise}
         */
        function send(payload, beacon, queueonfailure) {
            var body = JSON.stringify([{
                index: 0,
                methodname: METHOD_NAME,
                args: payload
            }]);
            if (beacon && navigator.sendBeacon) {
                var accepted = navigator.sendBeacon(
                    endpoint,
                    new Blob([body], {type: 'application/json'})
                );
                if (accepted) {
                    return Promise.resolve();
                }
            }

            var request;
            if (beacon && window.fetch) {
                request = fetch(endpoint, {
                    method: 'POST',
                    credentials: 'same-origin',
                    cache: 'no-store',
                    keepalive: true,
                    headers: {'Content-Type': 'application/json'},
                    body: body
                }).then(function(response) {
                    if (!response.ok) {
                        throw new Error('External service request failed');
                    }
                    return response.json();
                }).then(function(result) {
                    if (result[0] && result[0].error) {
                        throw new Error('External service rejected the signal');
                    }
                    return result[0] ? result[0].data : null;
                });
            } else {
                request = Ajax.call([{
                    methodname: METHOD_NAME,
                    args: payload
                }])[0];
            }

            return request.catch(function(error) {
                if (queueonfailure) {
                    enqueue(payload);
                    return null;
                }
                throw error;
            });
        }

        /**
         * Retry recent signals for this attempt.
         *
         * @return {Promise}
         */
        function flushQueue() {
            var now = Date.now();
            var queue = readQueue();
            var retained = [];
            var requests = [];

            queue.forEach(function(item) {
                if (!item.payload || now - item.queuedat > MAX_QUEUE_AGE_MS || item.attempts >= 3) {
                    return;
                }
                if (Number(item.payload.attemptid) !== Number(config.attemptId)) {
                    retained.push(item);
                    return;
                }
                item.attempts++;
                requests.push(send(item.payload, false, false).catch(function() {
                    retained.push(item);
                }));
            });
            return Promise.all(requests).then(function() {
                writeQueue(retained);
                return null;
            });
        }

        /**
         * Insert the visible monitoring status badge.
         */
        function addBadge() {
            var badge = document.createElement('div');
            badge.className = 'cdexamsave-monitor-badge';
            badge.setAttribute('role', 'status');
            badge.textContent = config.strings.badge;
            document.body.appendChild(badge);
        }

        /**
         * Show the student-facing incident acknowledgement.
         *
         * @param {Number} durationms Incident duration in milliseconds.
         */
        function showWarning(durationms) {
            if (!config.warnStudent) {
                return;
            }
            var existing = document.getElementById('cdexamsave-student-warning');
            if (existing) {
                existing.remove();
            }

            var overlay = document.createElement('div');
            overlay.id = 'cdexamsave-student-warning';
            overlay.className = 'cdexamsave-warning-overlay';
            overlay.setAttribute('role', 'dialog');
            overlay.setAttribute('aria-modal', 'true');
            overlay.setAttribute('aria-labelledby', 'cdexamsave-warning-title');

            var dialog = document.createElement('div');
            dialog.className = 'cdexamsave-warning-dialog';
            var title = document.createElement('h2');
            title.id = 'cdexamsave-warning-title';
            title.textContent = config.strings.warningTitle;
            var text = document.createElement('p');
            text.textContent = config.strings.warningText;
            var duration = document.createElement('p');
            duration.className = 'cdexamsave-warning-duration';
            duration.textContent = config.strings.duration.replace(
                '{$a}',
                Math.max(1, Math.round(durationms / 1000)) + ' s'
            );
            var button = document.createElement('button');
            button.type = 'button';
            button.className = 'btn btn-primary btn-lg';
            button.textContent = config.strings.continue;
            button.addEventListener('click', function() {
                overlay.remove();
            });

            dialog.appendChild(title);
            dialog.appendChild(text);
            dialog.appendChild(duration);
            dialog.appendChild(button);
            overlay.appendChild(dialog);
            document.body.appendChild(overlay);
            button.focus();
        }

        /**
         * Display the attempt status overlay.
         * @param {String} titletext Status heading.
         * @param {String} bodytext Explanation.
         * @param {String} mode Current display state.
         */
        function showControlOverlay(titletext, bodytext, mode) {
            var overlay = document.getElementById('cdexamsave-control-lock');
            if (!overlay) {
                overlay = document.createElement('div');
                overlay.id = 'cdexamsave-control-lock';
                overlay.className = 'cdexamsave-control-lock';
                overlay.setAttribute('role', 'alert');
                overlay.setAttribute('aria-live', 'assertive');
                var panel = document.createElement('section');
                panel.className = 'cdexamsave-control-panel';
                var icon = document.createElement('div');
                icon.className = 'cdexamsave-control-icon';
                icon.textContent = '!';
                var brand = document.createElement('p');
                brand.className = 'cdexamsave-control-brand';
                brand.textContent = 'CD ExamFocus Live';
                var title = document.createElement('h1');
                title.setAttribute('data-control-title', '');
                var body = document.createElement('p');
                body.setAttribute('data-control-body', '');
                var waiting = document.createElement('div');
                waiting.className = 'cdexamsave-control-waiting';
                var spinner = document.createElement('i');
                var waitingtext = document.createElement('span');
                waitingtext.textContent = config.strings.waiting;
                waiting.appendChild(spinner);
                waiting.appendChild(waitingtext);
                panel.appendChild(icon);
                panel.appendChild(brand);
                panel.appendChild(title);
                panel.appendChild(body);
                panel.appendChild(waiting);
                overlay.appendChild(panel);
                document.body.appendChild(overlay);
            }
            overlay.dataset.mode = mode || 'paused';
            var statusIcon = mode === 'terminated' ? '■' : '!';
            overlay.querySelector('.cdexamsave-control-icon').textContent = mode === 'resumed' ? '✓' : statusIcon;
            overlay.querySelector('[data-control-title]').textContent = titletext;
            overlay.querySelector('[data-control-body]').textContent = bodytext || '';
            overlay.querySelector('.cdexamsave-control-waiting').hidden = mode !== 'paused';
            document.documentElement.classList.add('cdexamsave-attempt-locked');
        }

        /**
         * Apply the latest control state returned by Moodle.
         * @param {Object} state Server response.
         * @returns {Object|null} Applied state.
         */
        function handleControlState(state) {
            if (!state) {
                return null;
            }
            pausedbyteacher = Boolean(state.paused);
            if (pausedbyteacher) {
                scheduleHeartbeat(1500);
            }
            if (state.terminated) {
                showControlOverlay(config.strings.terminated, '', 'terminated');
                window.setTimeout(function() {
                    window.location.assign(state.redirecturl || config.quizUrl);
                }, 1200);
            } else if (state.paused) {
                showControlOverlay(config.strings.pausedTitle, config.strings.pausedText, 'paused');
            } else {
                var lock = document.getElementById('cdexamsave-control-lock');
                if (lock) {
                    showControlOverlay(config.strings.resumed, '', 'resumed');
                    window.setTimeout(function() {
                        window.location.reload();
                    }, 900);
                }
            }
            return state;
        }

        /**
         * Commit the current loss to the server.
         *
         * @param {Boolean} beacon Prefer beacon transport.
         */
        function commitLoss(beacon) {
            if (!currentloss || currentloss.sent || intentionalnavigation) {
                return;
            }
            currentloss.sent = true;
            if (config.autoPause) {
                pausedbyteacher = true;
                scheduleHeartbeat(1500);
                showControlOverlay(config.strings.pausedTitle, config.strings.pausedText, 'paused');
            }
            send(completePayload({
                action: 'lost',
                eventuuid: currentloss.id,
                reason: currentloss.reason,
                clienttime: Math.floor(currentloss.startedat / 1000)
            }), beacon, true).then(handleControlState).catch(function() {
                // Retry status polling without claiming a teacher decision.
                scheduleHeartbeat(1500);
                return null;
            });
        }

        /**
         * Begin a possible focus-loss incident.
         *
         * @param {String} reason Detection reason.
         * @param {Boolean} immediate Whether to bypass the grace timer.
         */
        function loseFocus(reason, immediate) {
            if (intentionalnavigation) {
                return;
            }
            if (currentloss) {
                if (reason === 'visibility_hidden' || reason === 'pagehide' || reason === 'freeze') {
                    currentloss.reason = reason;
                }
                if (immediate) {
                    clearTimeout(currentloss.timer);
                    commitLoss(true);
                }
                return;
            }
            currentloss = {
                id: uuid(),
                reason: reason,
                startedat: Date.now(),
                sent: false,
                timer: null
            };
            if (immediate || config.gracePeriodMs <= 0) {
                commitLoss(true);
            } else {
                currentloss.timer = window.setTimeout(function() {
                    commitLoss(true);
                }, config.gracePeriodMs);
            }
        }

        /**
         * End and report the current incident.
         */
        function regainFocus() {
            if (!currentloss || intentionalnavigation) {
                return;
            }
            clearTimeout(currentloss.timer);
            var loss = currentloss;
            var durationms = Math.max(0, Date.now() - loss.startedat);
            currentloss = null;

            if (durationms < config.gracePeriodMs && !loss.sent) {
                return;
            }
            if (!loss.sent) {
                send(completePayload({
                    action: 'lost',
                    eventuuid: loss.id,
                    reason: loss.reason,
                    clienttime: Math.floor(loss.startedat / 1000)
                }), false, true);
            }
            send(completePayload({
                action: 'returned',
                eventuuid: loss.id,
                reason: loss.reason,
                duration: Math.max(1, Math.round(durationms / 1000))
            }), false, true).then(handleControlState).catch(function() {
                // Retry status polling without claiming a teacher decision.
                scheduleHeartbeat(1500);
                return null;
            });
            if (!config.autoPause) {
                showWarning(durationms);
            }
        }

        /**
         * Attach lifecycle listeners only after the init signal has been sent.
         */
        function attachListeners() {
            document.addEventListener('visibilitychange', function() {
                if (document.visibilityState === 'hidden') {
                    loseFocus('visibility_hidden', false);
                } else if (document.visibilityState === 'visible') {
                    regainFocus();
                }
            });
            window.addEventListener('blur', function() {
                loseFocus('window_blur', false);
            });
            window.addEventListener('focus', function() {
                if (document.visibilityState === 'visible') {
                    regainFocus();
                }
            });
            window.addEventListener('pagehide', function() {
                loseFocus('pagehide', true);
            });
            window.addEventListener('pageshow', function() {
                intentionalnavigation = false;
                if (document.visibilityState === 'visible') {
                    regainFocus();
                }
            });
            document.addEventListener('freeze', function() {
                loseFocus('freeze', true);
            });
            document.addEventListener('submit', function(event) {
                intentionalnavigation = true;
                if (currentloss) {
                    clearTimeout(currentloss.timer);
                    currentloss = null;
                }
                // If client-side validation cancels the navigation, resume
                // monitoring instead of leaving the attempt unprotected.
                window.setTimeout(function() {
                    if (event.defaultPrevented) {
                        intentionalnavigation = false;
                    }
                }, 0);
            }, true);
        }

        /**
         * Start the monitor and heartbeat loop.
         */
        function start() {
            addBadge();
            send(completePayload({action: 'init'}), false, false).then(handleControlState).catch(function() {
                // A later heartbeat or incident will initialise the session.
                return null;
            }).then(function() {
                attachListeners();
                return flushQueue();
            }).catch(function() {
                return null;
            });
            heartbeatcallback = function() {
                if (document.visibilityState === 'visible') {
                    flushQueue().then(function() {
                        return send(completePayload({action: 'heartbeat'}), false, false);
                    }).then(handleControlState).catch(function() {
                        return null;
                    }).finally(function() {
                        scheduleHeartbeat(pausedbyteacher ? 1500 : config.heartbeatMs);
                    });
                } else {
                    scheduleHeartbeat(pausedbyteacher ? 1500 : config.heartbeatMs);
                }
            };
            scheduleHeartbeat(pausedbyteacher ? 1500 : config.heartbeatMs);
            window.addEventListener('unload', function() {
                if (heartbeattimer) {
                    window.clearTimeout(heartbeattimer);
                }
            });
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
            if (!config || !config.attemptId || !window.crypto) {
                return;
            }
            createMonitor(config).start();
        }
    };
});
