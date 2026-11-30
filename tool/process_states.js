import { readFileSync, writeFileSync, readdirSync, mkdirSync, rmSync } from "fs";

/**
 * Clausewitz-ify JSON object.
 * @param {Object} object 
 * @param {number} level 
 * @param {boolean} isMultipleObjectMode
 * @returns Clausewitz-ified data.
 */
function clausewitzifyJson(object, level, isMultipleObjectMode) {
    const indentation = "\t".repeat(level);
    let result = "";

    for (const key in object) {
        const property = object[key];
        let data = indentation + key + " = ";

        if (property instanceof Array) {
            if (!isMultipleObjectMode) {
                data = "";

                for (let i = 0; i < property.length; i++) {
                    if (property[i] instanceof Object) {
                        data += clausewitzifyJson(object, level, true);
                    }
                    else {
                        data += indentation + key + " = " + property[i] + "\n";
                    }
                }
            }
            else {
                data += "{ " + property.join(" ") + " }";
            }
        }
        else if (property instanceof Object) {
            data += "{\n";

            for (const propKey in property) {
                if (property[propKey] instanceof Object) {
                    data += clausewitzifyJson(object, level + 1, true);
                }
                else {
                    data += indentation + "\t" + propKey + " = " + property[propKey] + "\n";
                }
            }

            data += indentation + "}\n";
        }
        else {
            data += property + "\n";
        }

        result += data;
    }

    return result;
}

function createEntryRegexWithKey(key, flags = "") {
    return new RegExp(key + " *= *([A-Za-z0-9]*)", flags);
}

const keyValueRegex = /([A-Za-z0-9_.]*) *= *([A-Za-z0-9{]*)/;
const ownerPairRegex = createEntryRegexWithKey("owner");
const idPairRegex = createEntryRegexWithKey("id");

const processTargets = JSON.parse(readFileSync("process_targets.json"));
const stateFiles = readdirSync("./states/");
const statesToProcess = {};

let processedFiles = 0;

rmSync("../history/states", { "recursive": true, "force": true });
mkdirSync("../history/states");

for (let i = 0; i < processTargets.statesToProcess.length; i++) {
    const entry = processTargets.statesToProcess[i];
    const target = entry.target;

    for (let si = 0; si < target.length; si++) {
        statesToProcess[target[si]] = entry;
    }
}

stateFiles.forEach(function (file) {
    let content = readFileSync("states/" + file).toString();
    let flag = false; // whether to save new file

    let historyLoc;
    let propertyAddingLoc;
    let owner = ownerPairRegex.exec(content)[1];
    let id = idPairRegex.exec(content)[1];
    let orgHistoryStr = "";

    const entry = statesToProcess[id] || statesToProcess[owner];
    let lines = content.split("\n");

    for (let i = 0; i < lines.length;) {
        const line = lines[i];
        const pairMatches = keyValueRegex.exec(line);

        if (pairMatches) {
            const key = pairMatches[1].toLowerCase();
            const value = pairMatches[2];

            if (key.startsWith("193")) {
                let bracketLevel = 0;
                let eb = 0;

                for (eb = i; eb < lines.length; eb++) {
                    if (lines[eb].trim().includes('{')) {
                        bracketLevel++;
                    }

                    if (lines[eb].trim().includes('}')) {
                        bracketLevel--;
                        if (bracketLevel <= 0) break;
                    }
                }

                lines.splice(i, eb - i + 1);
                flag = true;
                continue;
            }
            else if (key === "owner" || key === "controller" || key === "add_core_of" || key === "set_demilitarized_zone") {
                if (!historyLoc) {
                    historyLoc = content.indexOf(line);
                }

                lines.splice(i, 1);
                orgHistoryStr += line + "\n";
                continue;
            }
            else if (key === "id" || key === "name" || key === "manpower" || key === "state_category") {
                if (!historyLoc) {
                    propertyAddingLoc = content.indexOf(line) + line.length + 1;
                }
            }
        }

        i++;
    }

    content = lines.join("\n");

    if (entry) {
        if (entry.history) {
            content = content.slice(0, historyLoc) + clausewitzifyJson(entry.history, 2, false) + content.slice(historyLoc);
        }
        else {
            content = content.slice(0, historyLoc) + orgHistoryStr + content.slice(historyLoc);
        }

        if (entry.propertiesToAdd) {
            content = content.slice(0, propertyAddingLoc) + clausewitzifyJson(entry.propertiesToAdd, 1, false) + content.slice(propertyAddingLoc);
        }

        if (entry.entriesToRemove) {
            entry.entriesToRemove.forEach(function (key) {
                content = content.replaceAll(createEntryRegexWithKey(key, "g"), "");
            });
        }

        flag = true;
    }
    else {
        content = content.slice(0, historyLoc) + orgHistoryStr + content.slice(historyLoc);
    }

    if (flag) {
        writeFileSync("../history/states/" + file, content);
        console.log("Processed " + file);
        processedFiles++;
    }
});

console.log("Processed " + processedFiles + "/" + stateFiles.length + " states");