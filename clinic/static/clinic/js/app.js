(() => {
    const endpoints = {
        patients: "/api/patients/",
        doctors: "/api/doctors/",
        appointments: "/api/appointments/",
        treatments: "/api/treatments/",
        medicines: "/api/medicines/",
        prescriptionLines: "/api/treatment-medicines/",
    };
    const labels = {
        overview: "Overview",
        appointments: "Appointments",
        patients: "Patients",
        doctors: "Doctors",
        treatments: "Treatments",
        medicines: "Medicines",
    };
    const subtitles = {
        appointments: "Book visits, keep them on track, and review patient history.",
        patients: "Keep patient contact details together with their visit history.",
        doctors: "Manage the doctors available for new appointments.",
        treatments: "Review visit assessments, notes, and prescribed medicines.",
        medicines: "Maintain the medicine list used for prescriptions.",
    };
    const config = {
        patients: {
            title: "patient",
            fields: [
                { name: "name", label: "Full name", type: "text", required: true, max: 100 },
                { name: "date_of_birth", label: "Date of birth", type: "date", required: true },
                { name: "phone", label: "Phone number", type: "tel", required: true, max: 30 },
            ],
        },
        doctors: {
            title: "doctor",
            fields: [
                { name: "name", label: "Full name", type: "text", required: true, max: 100 },
                { name: "specialty", label: "Specialty", type: "text", required: true, max: 100 },
                { name: "is_active", label: "Available for new appointments", type: "checkbox" },
            ],
        },
        medicines: {
            title: "medicine",
            fields: [
                { name: "name", label: "Medicine name", type: "text", required: true, max: 100 },
                { name: "description", label: "Description (optional)", type: "textarea", max: 300 },
                { name: "is_active", label: "Available for new prescriptions", type: "checkbox" },
            ],
        },
        appointments: {
            title: "appointment",
            fields: [
                { name: "patient_id", label: "Patient", type: "select", required: true, source: "patients", text: item => item.name },
                { name: "doctor_id", label: "Doctor", type: "select", required: true, source: "doctors", filter: item => item.is_active, text: item => `${item.name} · ${item.specialty}` },
                { name: "appointment_at", label: "Date and time", type: "datetime-local", required: true },
                { name: "reason", label: "Visit reason", type: "textarea", required: true, max: 300 },
            ],
        },
        treatments: {
            title: "treatment",
            fields: [
                { name: "appointment_id", label: "Scheduled visit", type: "select", required: true, source: "appointments", filter: item => item.status === "scheduled" && !item.treatment, text: item => `${patientName(item.patient_id)} · ${formatDate(item.appointment_at)}` },
                { name: "assessment", label: "Assessment", type: "textarea", required: true },
                { name: "notes", label: "Treatment notes", type: "textarea", required: true },
            ],
        },
        prescriptionLines: {
            title: "prescription",
            fields: [
                { name: "treatment_id", label: "Treatment", type: "select", required: true, source: "treatments", text: item => `Visit #${item.appointment_id} · ${patientName(item.appointment_id)}` },
                { name: "medicine_id", label: "Medicine", type: "select", required: true, source: "medicines", filter: item => item.is_active, text: item => item.name },
                { name: "instructions", label: "Prescription instructions", type: "textarea", required: true, max: 500 },
            ],
        },
    };
    const data = {};
    let currentPage = "overview";
    let editing = null;
    let toastTimer;

    const $ = selector => document.querySelector(selector);
    const content = $("#page-content");
    const dialog = $("#record-dialog");
    const form = $("#record-form");

    function element(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = text;
        return node;
    }

    function patientName(id) {
        if (data.patients) {
            const patient = data.patients.find(item => item.id === Number(id));
            if (patient) return patient.name;
        }
        if (data.appointments) {
            const appointment = data.appointments.find(item => item.id === Number(id));
            if (appointment) return patientName(appointment.patient_id);
        }
        return `Patient #${id}`;
    }

    function doctorName(id) {
        const doctor = (data.doctors || []).find(item => item.id === Number(id));
        return doctor ? doctor.name : `Doctor #${id}`;
    }

    function formatDate(value) {
        if (!value) return "—";
        const date = new Date(value);
        return Number.isNaN(date.getTime())
            ? value
            : date.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
    }

    function formatDay(value) {
        if (!value) return "—";
        const date = new Date(`${value}T00:00:00`);
        return Number.isNaN(date.getTime())
            ? value
            : date.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
    }

    function localDateTimeInput(value) {
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return "";
        const pad = number => String(number).padStart(2, "0");
        return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
    }

    async function fetchCollection(url) {
        const records = [];
        let next = url;
        while (next) {
            const response = await fetch(next, { headers: { Accept: "application/json" } });
            if (!response.ok) throw new Error(`Could not load clinic records (${response.status}).`);
            const result = await response.json();
            if (Array.isArray(result)) {
                records.push(...result);
                next = null;
            } else {
                records.push(...(result.results || []));
                next = result.next;
            }
        }
        return records;
    }

    async function loadData() {
        const keys = Object.keys(endpoints);
        const results = await Promise.all(keys.map(key => fetchCollection(endpoints[key])));
        keys.forEach((key, index) => { data[key] = results[index]; });
        drawPage();
    }

    async function request(url, options = {}) {
        const method = options.method || "GET";
        const response = await fetch(url, {
            ...options,
            headers: {
                Accept: "application/json",
                ...(options.body ? { "Content-Type": "application/json" } : {}),
                ...(!["GET", "HEAD", "OPTIONS", "TRACE"].includes(method.toUpperCase())
                    ? { "X-CSRFToken": readCookie("csrftoken") }
                    : {}),
                ...options.headers,
            },
        });
        if (response.status === 204) return null;
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
            const messages = Object.entries(result).flatMap(([field, error]) => {
                const details = Array.isArray(error) ? error.join(" ") : String(error);
                return [field === "detail" ? details : `${field}: ${details}`];
            });
            throw new Error(messages.join("\n") || `Request failed (${response.status}).`);
        }
        return result;
    }

    function readCookie(name) {
        const prefix = `${name}=`;
        const cookie = document.cookie
            .split(";")
            .map(part => part.trim())
            .find(part => part.startsWith(prefix));
        return cookie ? decodeURIComponent(cookie.slice(prefix.length)) : "";
    }

    function setToday() {
        $("#today-label").textContent = new Date().toLocaleDateString(undefined, {
            weekday: "short", month: "short", day: "numeric", year: "numeric",
        });
    }

    function setPage(page) {
        currentPage = labels[page] ? page : "overview";
        if (location.hash !== `#${currentPage}`) location.hash = currentPage;
        drawPage();
    }

    function drawPage() {
        $("#breadcrumb-current").textContent = labels[currentPage];
        document.querySelectorAll("[data-page-link]").forEach(link => {
            link.classList.toggle("active", link.dataset.pageLink === currentPage);
            if (link.dataset.pageLink === currentPage) link.setAttribute("aria-current", "page");
            else link.removeAttribute("aria-current");
        });
        const title = currentPage === "overview" ? "Good day" : labels[currentPage];
        $("#page-title").textContent = title;
        $("#page-subtitle").textContent = subtitles[currentPage] || "A clear view of today's clinic flow.";
        const actionLabel = {
            overview: "New appointment",
            appointments: "New appointment",
            patients: "Add patient",
            doctors: "Add doctor",
            medicines: "Add medicine",
            treatments: "Record treatment",
        }[currentPage];
        $("#primary-action").querySelector("span").textContent = actionLabel;
        const icon = $("#primary-action use");
        icon.setAttribute("href", currentPage === "overview" || currentPage === "appointments" ? "#icon-appointments" : "#icon-plus");
        content.replaceChildren();
        if (!Object.keys(data).length) {
            content.append(element("div", "loading-state", "Loading clinic records…"));
            return;
        }
        if (currentPage === "overview") renderOverview();
        else renderTable(currentPage);
    }

    function stat(label, value, foot) {
        const card = element("article", "stat-card");
        card.append(element("div", "stat-label", label), element("div", "stat-value", value), element("div", "stat-foot", foot));
        return card;
    }

    function renderOverview() {
        const now = new Date();
        const todayCount = data.appointments.filter(item => {
            const date = new Date(item.appointment_at);
            return date.toDateString() === now.toDateString() && item.status !== "cancelled";
        }).length;
        const scheduled = data.appointments.filter(item => item.status === "scheduled").length;
        const stats = element("div", "stats-grid");
        stats.append(
            stat("Today's visits", todayCount, "Appointments scheduled for today"),
            stat("Scheduled visits", scheduled, "Visits awaiting their appointment"),
            stat("Patients", data.patients.length, "Patient records"),
            stat("Active doctors", data.doctors.filter(item => item.is_active).length, "Available for new bookings"),
        );
        const grid = element("div", "overview-grid");
        const upcomingCard = element("section", "content-card");
        const header = element("div", "card-header");
        const titleGroup = element("div");
        titleGroup.append(element("h2", "card-title", "Upcoming appointments"), element("p", "card-caption", "Scheduled visits, earliest first"));
        const viewAll = element("a", "text-button", "View all");
        viewAll.href = "#appointments";
        viewAll.addEventListener("click", event => { event.preventDefault(); setPage("appointments"); });
        header.append(titleGroup, viewAll);
        upcomingCard.append(header);
        const upcoming = data.appointments.filter(item => item.status === "scheduled")
            .sort((a, b) => new Date(a.appointment_at) - new Date(b.appointment_at)).slice(0, 5);
        upcomingCard.append(makeTable(
            ["PATIENT", "DOCTOR", "DATE & TIME", "STATUS"],
            upcoming.map(item => [
                { primary: patientName(item.patient_id), secondary: `Visit #${item.id}` },
                doctorName(item.doctor_id),
                formatDate(item.appointment_at),
                { badge: item.status },
            ]),
            "No upcoming visits", "Appointments you book will appear here.",
        ));
        const flowCard = element("section", "content-card overview-note");
        flowCard.append(element("h2", "card-title", "Visit flow"), element("p", "card-caption", "A simple path from booking to history"));
        const flow = element("div", "flow-list");
        [
            ["01", "Book a visit", "Choose a patient, active doctor, and future time."],
            ["02", "Record treatment", "Add the assessment and treatment notes."],
            ["03", "Complete the visit", "Add optional medicines, then mark it complete."],
        ].forEach(([number, titleText, desc]) => {
            const item = element("div", "flow-item");
            item.append(element("span", "flow-step", number));
            const copy = element("div");
            copy.append(element("strong", "", titleText), element("span", "", desc));
            item.append(copy);
            flow.append(item);
        });
        flowCard.append(flow);
        grid.append(upcomingCard, flowCard);
        content.append(stats, grid);
    }

    function makeTable(headers, rows, emptyTitle, emptyCopy) {
        const wrapper = element("div", "table-scroll");
        if (!rows.length) {
            const empty = element("div", "empty-state");
            empty.append(element("span", "empty-icon", "＋"), element("strong", "", emptyTitle), element("span", "", emptyCopy));
            wrapper.append(empty);
            return wrapper;
        }
        const table = document.createElement("table");
        const thead = document.createElement("thead");
        const headerRow = document.createElement("tr");
        headers.forEach(label => headerRow.append(element("th", "", label)));
        thead.append(headerRow);
        table.append(thead);
        const tbody = document.createElement("tbody");
        rows.forEach(row => {
            const tr = document.createElement("tr");
            row.forEach(value => {
                const td = document.createElement("td");
                if (value && typeof value === "object" && value.badge) {
                    const badge = element("span", `badge badge-${value.badge === "active" ? "active" : value.badge === "inactive" ? "inactive" : value.badge}`);
                    badge.textContent = value.badge;
                    td.append(badge);
                } else if (value && typeof value === "object" && value.primary) {
                    td.append(element("span", "cell-primary", value.primary));
                    if (value.secondary) td.append(element("span", "cell-secondary", value.secondary));
                } else if (value instanceof Node) {
                    td.append(value);
                } else {
                    td.textContent = value === undefined || value === null || value === "" ? "—" : String(value);
                }
                tr.append(td);
            });
            tbody.append(tr);
        });
        table.append(tbody);
        wrapper.append(table);
        return wrapper;
    }

    function actionButton(label, action, id, style = "text-button", extra = {}) {
        const button = element("button", style, label);
        button.type = "button";
        button.dataset.action = action;
        button.dataset.id = id;
        Object.entries(extra).forEach(([key, value]) => { button.dataset[key] = value; });
        return button;
    }

    function badgeValue(active) {
        return { badge: active ? "active" : "inactive" };
    }

    function tableContentFor(page, rows) {
        if (page === "patients") {
            return makeTable(["ID", "PATIENT", "DATE OF BIRTH", "PHONE", "ACTIONS"], rows.map(item => {
                const actions = element("div", "row-actions");
                actions.append(actionButton("History", "history", item.id));
                actions.append(actionButton("Edit", "edit", item.id));
                actions.append(actionButton("Delete", "delete", item.id, "text-button"));
                return [item.id, item.name, formatDay(item.date_of_birth), item.phone, actions];
            }), "No patients yet", "Add a patient to start a clinic record.");
        }
        if (page === "doctors") {
            return makeTable(["ID", "DOCTOR", "SPECIALTY", "AVAILABILITY", "ACTIONS"], rows.map(item => {
                const actions = element("div", "row-actions");
                actions.append(actionButton("Edit", "edit", item.id));
                actions.append(actionButton(item.is_active ? "Deactivate" : "Activate", "toggle-active", item.id));
                return [item.id, item.name, item.specialty, badgeValue(item.is_active), actions];
            }), "No doctors yet", "Add an active doctor before booking visits.");
        }
        if (page === "medicines") {
            return makeTable(["ID", "MEDICINE", "DESCRIPTION", "AVAILABILITY", "ACTIONS"], rows.map(item => {
                const actions = element("div", "row-actions");
                actions.append(actionButton("Edit", "edit", item.id));
                actions.append(actionButton(item.is_active ? "Deactivate" : "Activate", "toggle-active", item.id));
                return [item.id, item.name, item.description || "—", badgeValue(item.is_active), actions];
            }), "No medicines yet", "Add medicines for doctors to prescribe.");
        }
        if (page === "appointments") {
            return makeTable(["VISIT", "PATIENT", "DOCTOR", "DATE & TIME", "STATUS", "ACTIONS"], rows.map(item => {
                const actions = element("div", "row-actions");
                if (item.status === "scheduled") {
                    if (!item.treatment) actions.append(actionButton("Record treatment", "record-treatment", item.id, "button button-small button-outline"));
                    else actions.append(actionButton("Complete", "complete", item.id, "button button-small button-primary"));
                    actions.append(actionButton("Cancel", "cancel-appointment", item.id, "text-button"));
                    actions.append(actionButton("Edit", "edit", item.id));
                }
                return [
                    { primary: `Visit #${item.id}`, secondary: item.reason },
                    { primary: patientName(item.patient_id), secondary: `Patient #${item.patient_id}` },
                    { primary: doctorName(item.doctor_id), secondary: `Doctor #${item.doctor_id}` },
                    formatDate(item.appointment_at),
                    { badge: item.status },
                    actions,
                ];
            }), "No appointments yet", "Create a booking with a patient and an active doctor.");
        }
        const treatments = rows.map(item => {
            const appointment = data.appointments.find(visit => visit.id === item.appointment_id);
            const medicineNames = data.prescriptionLines
                .filter(line => line.treatment_id === item.id)
                .map(line => (data.medicines.find(medicine => medicine.id === line.medicine_id) || {}).name || "Medicine");
            const details = element("div", "row-actions");
            details.append(actionButton("+ Add medicine", "add-prescription", item.id, "button button-small button-outline"));
            return [
                { primary: patientName(appointment ? appointment.patient_id : 0), secondary: `Treatment #${item.id} · Visit #${item.appointment_id}` },
                appointment ? doctorName(appointment.doctor_id) : "—",
                { primary: item.assessment, secondary: item.notes },
                medicineNames.length ? medicineNames.join(", ") : "None",
                details,
            ];
        });
        return makeTable(["PATIENT / VISIT", "DOCTOR", "ASSESSMENT & NOTES", "MEDICINES", "ACTIONS"], treatments, "No treatments recorded", "Record a treatment from a scheduled appointment.");
    }

    function renderTable(page) {
        const toolbar = element("div", "table-toolbar");
        const search = element("label", "search-box");
        const searchIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        searchIcon.setAttribute("aria-hidden", "true");
        const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
        use.setAttribute("href", "#icon-search");
        searchIcon.append(use);
        search.append(searchIcon);
        const input = document.createElement("input");
        input.type = "search";
        input.id = "table-search";
        input.placeholder = "Search records";
        input.setAttribute("aria-label", `Search ${labels[page].toLowerCase()}`);
        search.append(input);
        toolbar.append(search);

        const card = element("section", "content-card");
        const header = element("div", "card-header");
        const titleGroup = element("div");
        const count = (data[page] || []).length;
        titleGroup.append(element("h2", "card-title", labels[page]), element("p", "card-caption", `${count} ${count === 1 ? "record" : "records"}`));
        header.append(titleGroup, toolbar);
        card.append(header);
        const tableArea = element("div");
        tableArea.id = "record-table";
        card.append(tableArea);
        content.append(card);

        const sourceKey = page === "treatments" ? "treatments" : page;
        const sourceRows = (data[sourceKey] || []).slice();
        if (page === "appointments") {
            sourceRows.sort((a, b) => new Date(b.appointment_at) - new Date(a.appointment_at));
        }
        const drawRows = (query = "") => {
            const filtered = sourceRows.filter(item => !query || JSON.stringify(item).toLowerCase().includes(query.toLowerCase()) ||
                (page === "appointments" && `${patientName(item.patient_id)} ${doctorName(item.doctor_id)}`.toLowerCase().includes(query.toLowerCase())));
            tableArea.replaceChildren(tableContentFor(page, filtered));
        };
        drawRows();
        input.addEventListener("input", () => drawRows(input.value.trim()));
        tableArea.addEventListener("click", onTableAction);
    }

    function renderHistory(patientId) {
        setPage("appointments");
        const search = $("#table-search");
        if (search) {
            search.value = patientName(patientId);
            search.dispatchEvent(new Event("input"));
        }
    }

    function openForm(resource, id = null, preset = {}) {
        const definition = config[resource];
        if (!definition) return;
        const record = id ? (data[resource] || []).find(item => item.id === Number(id)) : null;
        editing = { resource, id: record ? record.id : null, preset };
        $("#dialog-title").textContent = `${record ? "Edit" : resource === "prescriptionLines" ? "Add" : resource === "treatments" ? "Record" : "Add"} ${definition.title}`;
        $("#save-record").textContent = record ? "Save changes" : resource === "prescriptionLines" ? "Add to treatment" : "Save record";
        $("#form-error").textContent = "";
        const fields = $("#form-fields");
        fields.replaceChildren();
        definition.fields.forEach(field => {
            const wrapper = element("div", field.type === "checkbox" ? "field field-checkbox" : "field");
            const label = element("label", "", field.label);
            label.htmlFor = `field-${field.name}`;
            let control;
            if (field.type === "select") {
                control = document.createElement("select");
                control.required = Boolean(field.required);
                const emptyOption = element("option", "", `Select ${field.label.toLowerCase()}`);
                emptyOption.value = "";
                control.append(emptyOption);
                (data[field.source] || []).filter(item => !field.filter || field.filter(item)).forEach(item => {
                    const option = element("option", "", field.text ? field.text(item) : `${item.name} #${item.id}`);
                    option.value = item.id;
                    control.append(option);
                });
            } else if (field.type === "textarea") {
                control = document.createElement("textarea");
                control.rows = 3;
            } else {
                control = document.createElement("input");
                control.type = field.type;
            }
            control.id = `field-${field.name}`;
            control.name = field.name;
            if (field.type === "checkbox") {
                control.checked = record ? Boolean(record[field.name]) : (preset[field.name] ?? true);
            } else {
                control.required = Boolean(field.required);
                if (field.max) control.maxLength = field.max;
                const value = record ? record[field.name] : preset[field.name];
                if (value !== undefined && value !== null) {
                    control.value = field.type === "datetime-local"
                        ? localDateTimeInput(value)
                        : value;
                }
            }
            if (field.type === "checkbox") wrapper.append(control, label);
            else wrapper.append(label, control);
            fields.append(wrapper);
        });
        dialog.showModal();
    }

    function formPayload(resource) {
        const payload = {};
        config[resource].fields.forEach(field => {
            const control = form.elements.namedItem(field.name);
            if (field.type === "checkbox") payload[field.name] = control.checked;
            else if (field.type === "datetime-local" && control.value) payload[field.name] = new Date(control.value).toISOString();
            else payload[field.name] = control.value.trim();
        });
        return payload;
    }

    function showToast(message) {
        const node = $("#toast");
        node.textContent = message;
        node.classList.add("visible");
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => node.classList.remove("visible"), 2600);
    }

    async function onFormSubmit(event) {
        event.preventDefault();
        if (!editing) return;
        const { resource, id } = editing;
        const target = resource === "prescriptionLines" ? "prescriptionLines" : resource;
        const payload = formPayload(resource);
        const url = `${endpoints[target]}${id ? `${id}/` : ""}`;
        $("#save-record").disabled = true;
        $("#form-error").textContent = "";
        try {
            await request(url, {
                method: id ? "PUT" : "POST",
                body: JSON.stringify(payload),
            });
            dialog.close();
            showToast(`${config[resource].title[0].toUpperCase()}${config[resource].title.slice(1)} saved`);
            await loadData();
        } catch (error) {
            $("#form-error").textContent = error.message;
        } finally {
            $("#save-record").disabled = false;
        }
    }

    async function onTableAction(event) {
        const button = event.target.closest("[data-action]");
        if (!button) return;
        const action = button.dataset.action;
        const id = Number(button.dataset.id);
        const records = data[currentPage] || [];
        const record = records.find(item => item.id === id);
        if (action === "history") {
            renderHistory(id);
            return;
        }
        if (action === "edit") {
            openForm(currentPage, id);
            return;
        }
        if (action === "record-treatment") {
            openForm("treatments", null, { appointment_id: id });
            return;
        }
        if (action === "add-prescription") {
            openForm("prescriptionLines", null, { treatment_id: id });
            return;
        }
        if (action === "toggle-active" && record) {
            try {
                await request(`${endpoints[currentPage]}${id}/`, {
                    method: "PATCH",
                    body: JSON.stringify({ is_active: !record.is_active }),
                });
                await loadData();
                showToast(record.is_active ? "Record deactivated" : "Record activated");
            } catch (error) {
                showToast(error.message);
            }
            return;
        }
        if (action === "complete" || action === "cancel-appointment") {
            const status = action === "complete" ? "completed" : "cancelled";
            const prompt = action === "complete"
                ? "Mark this visit as completed?"
                : "Cancel this scheduled visit?";
            if (!window.confirm(prompt)) return;
            try {
                await request(`${endpoints.appointments}${id}/`, {
                    method: "PATCH",
                    body: JSON.stringify({ status }),
                });
                await loadData();
                showToast(action === "complete" ? "Visit completed" : "Visit cancelled");
            } catch (error) {
                showToast(error.message);
            }
            return;
        }
        if (action === "delete") {
            if (!window.confirm("Delete this patient record? This is allowed only if no visits refer to it.")) return;
            try {
                await request(`${endpoints.patients}${id}/`, { method: "DELETE" });
                await loadData();
                showToast("Patient deleted");
            } catch (error) {
                showToast(error.message);
            }
        }
    }

    document.querySelectorAll("[data-page-link]").forEach(link => {
        link.addEventListener("click", event => {
            event.preventDefault();
            setPage(link.dataset.pageLink);
        });
    });
    $("#primary-action").addEventListener("click", () => {
        const resource = currentPage === "overview" || currentPage === "appointments"
            ? "appointments"
            : currentPage === "treatments" ? "treatments" : currentPage;
        openForm(resource);
    });
    $("#close-dialog").addEventListener("click", () => dialog.close());
    $("#cancel-dialog").addEventListener("click", () => dialog.close());
    form.addEventListener("submit", onFormSubmit);
    dialog.addEventListener("click", event => {
        if (event.target === dialog) dialog.close();
    });
    window.addEventListener("hashchange", () => {
        const page = location.hash.slice(1) || "overview";
        if (labels[page]) {
            currentPage = page;
            drawPage();
        }
    });

    setToday();
    currentPage = labels[location.hash.slice(1)] ? location.hash.slice(1) : "overview";
    content.append(element("div", "loading-state", "Loading clinic records…"));
    loadData().catch(error => {
        content.replaceChildren(element("div", "empty-state", error.message));
    });
})();
