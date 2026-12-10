import { handleCopy } from '../5etools-conversion/copy';
import {
    ClassBase,
    ClassFeature,
    ClassResourceValue,
    Multiclassing,
    ReskinBaseClass,
    SubclassBase,
    SubclassFeatureBase,
} from '../../5etools-collector/types/class';
import { ClassProficiencies, ClassProficiency, SkillProficiency } from '../../5etools-collector/types/internal/base';
import { Databank, getKey } from '../data';
import { ProficiencyOptions, ReprintData, parseAbilityScore, parseReprint, parseSkillProficiency } from '../parse/base';
import { checkForDisallowedSymbols, cleanDNDText } from '../parse/clean';
import {
    Description,
    DescriptionList,
    DescriptionTable,
    DescriptionType,
    List,
    containsUnresolvedReferences,
    flattenListEntries,
    parseDescriptions,
} from '../parse/description';
import { getClassesUrl, getSubclassUrl } from '../parse/urls';
import { capitalize, entrySort, getNumberSign, joinStringsWithAnd, joinStringsWithOr } from '../util';
import { ParsedFeat } from './feats';

export interface ClassFeatureDictionary {
    [classKey: string]: ParsedClassFeature[];
}

interface SubclassDictionary {
    [subclassKey: string]: ParsedSubclass;
}

interface PaginatedDescriptions {
    [level: number]: Description[];
}

export interface ParsedClassFeature {
    name: string;
    source: string;
    level: number;

    className: string;
    classSource: string;
    classKey: string;
    subclassName: string | null;
    subclassSource: string | null;
    subclassKey: string | null;
    descriptions: Description[] | null;
}

interface ParsedStartingProficiencies {
    armor: string[];
    weapons: string[];
    tools: string[];
    skills: ProficiencyOptions | null;
    saving: string[];
}

interface SubclassData {
    name: string;
    source: string;
    url: string;
    reprint: ReprintData | null;
}

export interface ParsedClass {
    name: string;
    source: string;
    url: string;

    maxLevel: number;
    primaryAbility: string | null;
    spellcastAbility: string | null;
    startingProficiencies: ParsedStartingProficiencies | null;
    hp: number | null;
    baseInfo: Description[] | null;

    levelResources: PaginatedDescriptions;
    levelFeatures: PaginatedDescriptions;
    subclassLevelFeatures: { [subclass: string]: PaginatedDescriptions } | null;
    subclassData: { [subclass: string]: SubclassData } | null;
    subclassUnlockLevel: number | null;

    reprint: ReprintData | null;
}

interface ParsedSubclass {
    name: string;
    source: string;
    key: string;
    classKey: string;
    levelFeatures: ParsedClassFeature[] | null;

    reprint: ReprintData | null;
}

export function parseClassProficiency(classProficiency: string | ClassProficiency): string {
    if (typeof classProficiency === 'string') return cleanDNDText(classProficiency);
    if (classProficiency.full) return classProficiency.full;
    if (classProficiency.optional) return `${classProficiency.proficiency} (Optional)`;
    return classProficiency.proficiency;
}

export function parseClassResourceValue(value: ClassResourceValue): string {
    if (typeof value === 'number') return `${value}`;
    if (typeof value === 'string') return cleanDNDText(value);

    switch (value.type) {
        case 'bonus': {
            const sign = getNumberSign(value.value, true);
            return `${sign}${value.value}`;
        }
        case 'dice': {
            const number = value.toRoll[0].number;
            const faces = value.toRoll[0].faces;
            return `${number}d${faces}`;
        }
        case 'bonusSpeed': {
            const sign = getNumberSign(value.value, true);
            return `${sign}${value.value} ft.`;
        }
        default: {
            throw `Unsupported classTableGroups row-type ${value}`;
        }
    }
}

function parseClassFeature(feature: ClassFeature | SubclassFeatureBase): ParsedClassFeature {
    const name = feature.name;
    const source = feature.source;
    const level = feature.level;
    const className = feature.className;
    const classSource = feature.classSource || 'PHB';
    const classKey = getKey(className, classSource);
    const descriptions = feature.entries ? parseDescriptions('', feature.entries) : null;

    let subclassName = null;
    let subclassSource = null;
    let subclassKey = null;
    if ('subclassShortName' in feature && 'subclassSource' in feature) {
        subclassName = feature.subclassShortName;
        subclassSource = feature.subclassSource;
        subclassKey = getKey(subclassName, subclassSource);
    }

    return {
        name,
        source,
        level,
        className,
        classSource,
        classKey,
        subclassName,
        subclassSource,
        subclassKey,
        descriptions,
    };
}

function parseSubclass(data: SubclassBase, subclassFeatures: ClassFeatureDictionary): ParsedSubclass {
    const name = data.name;
    const source = data.source;
    const key = getKey(data.shortName, data.source);
    const classKey = getKey(data.className, data.classSource);

    let levelFeatures: ParsedClassFeature[] | null = null;
    if (data.subclassFeatures) {
        const features = Object.values(subclassFeatures).flat();
        for (const subclassFeature of data.subclassFeatures) {
            const parts = subclassFeature.split('|');
            const featName = parts[0];
            const level = parseInt(parts[5]);

            if (typeof level !== 'number') {
                throw `Subclass feature-level was not a number ${parts}`;
            }

            for (const feat of features) {
                if (feat.subclassKey !== key) continue;
                if (feat.name !== featName) continue;
                if (feat.level !== level) continue;

                if (levelFeatures === null) levelFeatures = [];
                levelFeatures.push({ ...feat, level: level });
            }
        }
    }

    const reprint = parseReprint(data, null);

    return {
        name,
        source,
        key,
        classKey,
        levelFeatures,
        reprint,
    };
}

function parseStartingProficiencies(data: ClassBase): ParsedStartingProficiencies | null {
    if (!data.startingProficiencies) return null;
    const prof = data.startingProficiencies;

    return {
        armor: prof.armor?.map(parseClassProficiency) ?? [],
        tools: prof.tools?.map(parseClassProficiency) ?? [],
        weapons: prof.weapons?.map(parseClassProficiency) ?? [],
        skills: parseSkillProficiency(prof.skills),
        saving: data.proficiency?.map((p: string) => cleanDNDText(p, true)) ?? [],
    };
}

function findMaxClassLevel(feats: ParsedClassFeature[]) {
    return Math.max(...feats.map((feat) => feat.level));
}

function parseClass(
    data: ClassBase,
    features: ClassFeatureDictionary,
    subclassFeatures: ClassFeatureDictionary,
    subclasses: SubclassDictionary
): ParsedClass {
    const name = data.name;
    const source = data.source;
    const url = getClassesUrl(name, source);
    const key = getKey(name, source);
    const maxLevel = findMaxClassLevel(features[key]);

    const primaryAbility = parsePrimaryAbility(data);
    const spellcastAbility = data.spellcastingAbility ? parseAbilityScore(data.spellcastingAbility) : null;
    const startingProficiencies = parseStartingProficiencies(data);
    const hp = data.hd?.faces ?? null; // The faces-value is also the starting hp value. The HP-die's 'number' value is always 1 (1dN)
    const baseInfo = parseBaseInfo(data);

    const levelResources = parseLevelResources(data, maxLevel);
    const levelFeatures = parseLevelFeatures(name, source, features);
    const { subclassLevelFeatures, subclassUnlockLevel, subclassData } = parseSubclassData(
        subclasses,
        subclassFeatures
    );

    const reprint = parseReprint(data, 'classes');

    return {
        name,
        source,
        url,
        maxLevel,
        subclassUnlockLevel,
        primaryAbility,
        spellcastAbility,
        startingProficiencies,
        hp,
        baseInfo,
        levelResources,
        levelFeatures,
        subclassLevelFeatures,
        subclassData,
        reprint,
    };
}

function parsePrimaryAbility(data: ClassBase): string | null {
    if (!data.primaryAbility) return null;

    const groups: string[] = data.primaryAbility.map((abilityGroup) => {
        const andGroup = Object.keys(abilityGroup).map(parseAbilityScore);
        return joinStringsWithAnd(andGroup);
    });

    return joinStringsWithOr(groups);
}

function parseClassArmorProficiencies(proficiency: (string | ClassProficiency)[]): string[] {
    const armors: string[] = [];
    let hasShields = false;

    for (const armorType of proficiency) {
        const armor = parseClassProficiency(armorType);
        if (armor === 'shield') hasShields = true;
        else if (typeof armorType === 'object' && armorType.full) armors.push(armor);
        else if (armor) armors.push(`${armor} armor`);
    }

    if (hasShields) armors.push('shields');
    return armors;
}

function parseClassSkillProficiencies(proficiency: SkillProficiency[]): string[] {
    const skills = [];
    for (const skillProficiencies of proficiency) {
        if (skillProficiencies.any) return [`Any ${skillProficiencies.any}`];
        if (!skillProficiencies.choose) continue;

        const chooseFrom = skillProficiencies.choose.from;
        const count = skillProficiencies.choose.count ?? 0;
        if (!chooseFrom || count === 0) continue;
        skills.push(`Choose ${count}: ${joinStringsWithOr(chooseFrom)}`);
    }

    return skills;
}

function parseClassProficiencies(proficiencies: ClassProficiencies | undefined): Description[] {
    if (!proficiencies) return [];
    const prof = structuredClone(proficiencies);
    // We delete these because they offer no special information.
    delete prof.toolProficiencies;
    delete prof.weaponProficiencies;
    delete prof.armorProficiencies;

    const entries: string[] = [];
    if (prof.skills) {
        const skills = parseClassSkillProficiencies(prof.skills);
        entries.push(`Skill Proficiencies: ${joinStringsWithAnd(skills)}`);
        delete prof.skills;
    }

    if (prof.weapons) {
        const weapons = prof.weapons.map(parseClassProficiency);
        entries.push(`Weapon Proficiencies: ${joinStringsWithAnd(weapons)}`);
        delete prof.weapons;
    }

    if (prof.tools) {
        const tools = prof.tools.map(parseClassProficiency);
        entries.push(`Tool Proficiencies: ${joinStringsWithAnd(tools)}`);
        delete prof.tools;
    }

    if (prof.armor) {
        const armor = parseClassArmorProficiencies(prof.armor);
        entries.push(`Armor Proficiencies: ${joinStringsWithAnd(armor)}`);
        delete prof.armor;
    }

    if (Object.keys(prof).length > 0) throw `Unhandled class proficiencies in: ${JSON.stringify(prof)}`;
    if (entries.length === 0) return [];
    return [
        {
            name: 'Proficiencies',
            type: DescriptionType.list,
            list: {
                type: 'list',
                caption: '',
                entries: entries,
            },
        },
    ];
}

function parseMulticlassing(data: Multiclassing): Description[] {
    if (!data) {
        return [];
    }

    if (Object.keys(data).length === 0) {
        return [];
    }

    const multiclassData: Description[] = [];

    // Requirements
    let requirements = data.requirements;
    if (requirements) {
        let useAnd = true;
        if ('or' in requirements) {
            requirements = requirements.or[0];
            useAnd = false;
        }

        const skills: string[] = Object.entries(requirements).map(
            ([ability, lvl]) => `${lvl} ${parseAbilityScore(ability)}`
        );
        const reqs = useAnd ? joinStringsWithAnd(skills) : joinStringsWithOr(skills);
        const text = `Ability requirements: At least ${reqs}`;

        multiclassData.push({
            name: '',
            type: DescriptionType.text,
            value: text,
        });
    }

    // Proficiencies
    if (data.proficienciesGained) {
        multiclassData.push(...parseClassProficiencies(data.proficienciesGained));
    }

    return multiclassData;
}

function parseBaseInfo(data: ClassBase): Description[] {
    const info: Description[] = [];

    const name = data.name;

    // Hit dice
    if (data.hd) {
        const sides = data.hd.number;
        const faces = data.hd.faces;

        const die = `${sides}d${faces}`;
        const averageHp = Math.floor(faces / 2) + 1;
        const entries = [
            `HP Die: ${die}`,
            `Level 1 ${name} HP: ${faces} + Con. mod`,
            `HP per ${name} level: ${die} + Con. mod *or* ${averageHp} + Con. mod`,
        ];

        info.push({
            name: 'Health',
            type: DescriptionType.list,
            list: { type: 'list', caption: '', entries: entries },
        });
    }

    // Saving throw proficiencies
    if (data.proficiency) {
        const savingProficiencies = data.proficiency.map(parseAbilityScore);
        info.push({
            name: 'Saving Throw Proficiencies',
            type: DescriptionType.list,
            list: { type: 'list', caption: '', entries: savingProficiencies },
        });
    }

    // Starting proficiencies (e.g. skills, tools, armor...)
    if (data.startingProficiencies) {
        info.push(...parseClassProficiencies(data.startingProficiencies));
    }

    // Starting equipment
    if (data.startingEquipment) {
        const equipment = data.startingEquipment.default ?? data.startingEquipment.entries;

        if (equipment) {
            const entries: string[] = [];
            const sublist: Description[] = [];
            for (const entry of equipment) {
                if (typeof entry == 'string') {
                    entries.push(capitalize(cleanDNDText(entry)));
                    continue;
                }
                sublist.push(...parseDescriptions('', [entry]));
            }

            if (sublist.length === 1 && sublist[0].type === DescriptionType.list) {
                // TLOTRR (partnered) stores equipment in a sublist, as it needs a caption to explain specific setting mechanics.
                const listDesc = sublist[0] as DescriptionList;
                info.push({
                    name: 'Starting Equipment',
                    type: DescriptionType.list,
                    list: {
                        type: 'list',
                        caption: entries[0] ?? listDesc.list.caption,
                        entries: listDesc.list.entries,
                    },
                });
            } else if (entries.length === 1) {
                info.push({
                    name: 'Starting Equipment',
                    type: DescriptionType.text,
                    value: entries[0],
                });
            } else {
                info.push({
                    name: 'Starting Equipment',
                    type: DescriptionType.list,
                    list: { type: 'list', caption: '', entries: entries },
                });
            }
        }
    }

    // Multi-classing
    let multiclassing = [];
    if (data.multiclassing) {
        multiclassing = parseMulticlassing(data.multiclassing);
        if (multiclassing.length > 0) {
            // Add the multiclassing header
            multiclassing[0].name = 'Multiclassing';
            info.push(...multiclassing);
        }
    }

    // If no multiclass data is present, use default. (Does not apply to sidekick classes)
    if (multiclassing.length === 0 && !name.toLowerCase().includes('sidekick')) {
        info.push({
            name: 'Multiclassing',
            type: DescriptionType.text,
            value: 'To qualify for a new class, you must have a score of at least 13 in the primary ability of the new class and your current classes.',
        });
    }

    return info;
}

function parseSpellSlotTables(data: ClassBase): DescriptionTable[] {
    if (!data.classTableGroups) {
        return [];
    }
    const spellSlotTables: DescriptionTable[] = [];
    for (const tableGroup of data.classTableGroups) {
        if (!tableGroup.rowsSpellProgression) continue;

        const headers = tableGroup.colLabels.map((label: string) => cleanDNDText(label, true));
        const title = tableGroup.title ?? 'Spell Slots per Spell Level';

        for (const spellRow of tableGroup.rowsSpellProgression) {
            spellSlotTables.push({
                name: title,
                type: DescriptionType.table,
                table: {
                    type: 'table',
                    title,
                    headers,
                    rows: [spellRow],
                },
            });
        }

        break;
    }

    return spellSlotTables;
}

function parseSpellLevelResources(data: ClassBase, maxLevel: number): string[] {
    // Initialize an array of arrays, one for each level
    const spellResources: string[][] = Array.from({ length: maxLevel }, () => []);

    if (data.cantripProgression) {
        for (let i = 0; i < data.cantripProgression.length; i++) {
            const cantripCount = data.cantripProgression[i];
            if (cantripCount != null) {
                spellResources[i].push(`${cantripCount} Cantrips known`);
            }
        }
    }

    const spellsKnown = data.spellsKnownProgression ?? data.spellsKnownProgressionFixed;
    if (spellsKnown) {
        let spellTotal = 0;
        for (let i = 0; i < spellsKnown.length; i++) {
            spellTotal = data.spellsKnownProgression ? spellsKnown[i] : spellTotal + spellsKnown[i];
            if (spellTotal != null) {
                spellResources[i].push(`${spellTotal} Spells known`);
            }
        }
    }

    if (data.preparedSpellsProgression) {
        for (let i = 0; i < data.preparedSpellsProgression.length; i++) {
            const preparedCount = data.preparedSpellsProgression[i];
            if (preparedCount != null) {
                spellResources[i].push(`${preparedCount} Prepared Spells`);
            }
        }
    }

    // Check if all spellResources are empty
    if (spellResources.every((arr) => arr.length === 0)) return [];

    const result: string[] = [];
    for (let i = 0; i < spellResources.length; i++) {
        result.push(spellResources[i].join('\n'));
    }
    return result;
}

function parseClassResources(data: ClassBase): string[] {
    const classResources: string[] = [];
    if (!data.classTableGroups) return [];

    for (const tableGroup of data.classTableGroups) {
        const colLabels = tableGroup.colLabels;
        const rows = tableGroup.rows;
        if (!rows) continue;

        for (let level = 0; level < rows.length; level++) {
            const row = rows[level];
            const text: string[] = [];

            // Every class has the same proficiency-bonus scaling, starting on +2, scaling with 1 every 4 levels.
            text.push(`+${2 + Math.floor(level / 4)} Proficiency Bonus`);

            for (let i = 0; i < row.length; i++) {
                const label = cleanDNDText(colLabels[i]);
                if (label.toLowerCase().includes('spell')) continue;
                if (label.toLowerCase().includes('cantrip')) continue;

                const value = parseClassResourceValue(row[i]);
                text.push(`${value} ${label}`);
            }

            classResources.push(text.join('\n'));
        }
    }

    return classResources;
}

function parseLevelResources(data: ClassBase, maxLevel: number): PaginatedDescriptions {
    const spellSlotTables = parseSpellSlotTables(data);
    const spellResources = parseSpellLevelResources(data, maxLevel);
    const classResources = parseClassResources(data);

    const levelResources: PaginatedDescriptions = {};
    for (let i = 0; i < maxLevel; i++) {
        const level = i + 1;
        levelResources[level] = [];

        if (spellSlotTables[i]) {
            levelResources[level].push(spellSlotTables[i]);
        }

        if (spellResources[i]) {
            levelResources[level].push({
                name: 'Spellcasting',
                type: DescriptionType.text,
                value: spellResources[i],
            });
        }
        if (classResources[i]) {
            levelResources[level].push({
                name: 'Class Resources',
                type: DescriptionType.text,
                value: classResources[i],
            });
        }
    }

    return levelResources;
}

function parseLevelFeatures(
    name: string,
    source: string,
    classFeatures: ClassFeatureDictionary
): PaginatedDescriptions {
    const key = getKey(name, source);
    const features = classFeatures[key];

    const levelFeatures: PaginatedDescriptions = {};
    for (const feature of features) {
        const level = feature.level;
        levelFeatures[level] ??= [];

        if (feature.descriptions) {
            const descriptions = feature.descriptions.map((desc) => ({ ...desc }));
            descriptions[0].name = feature.name;
            levelFeatures[level].push(...descriptions);
        }
    }

    return levelFeatures;
}

function parseSubclassData(
    subclasses: SubclassDictionary,
    subclassFeats: ClassFeatureDictionary
): {
    subclassUnlockLevel: number | null;
    subclassLevelFeatures: Record<string, PaginatedDescriptions>;
    subclassData: Record<string, SubclassData>;
} {
    const result: { [subclass: string]: PaginatedDescriptions } = {};
    const subclassData: { [subclass: string]: SubclassData } = {};
    let lowestLevel = 999;

    for (const key in subclasses) {
        const subclass = subclasses[key];

        if (!subclass.levelFeatures) continue;

        for (const feature of subclass.levelFeatures) {
            const subclassKey = feature.subclassKey;
            const levelKey = feature.level;

            if (!subclassKey) continue;
            if (!feature.descriptions) continue;

            if (feature.level < lowestLevel) lowestLevel = feature.level;
            if (!result[subclassKey]) result[subclassKey] = {};
            if (!result[subclassKey][levelKey]) result[subclassKey][levelKey] = [];

            result[subclassKey][levelKey].push(...feature.descriptions);
            subclassData[subclassKey] = {
                name: subclass.name,
                source: subclass.source,
                url: getSubclassUrl(feature.className, feature.classSource, subclass.name, subclass.source, null),
                reprint: subclass.reprint,
            };
        }
    }

    for (const subclass in result) {
        for (const level in result[subclass]) {
            if (result[subclass][level].length > 0) {
                result[subclass][level][0].name = `${subclass} Features`;
                result[subclass][level] = resolveDescriptionReferences(result[subclass][level], null, subclassFeats);
            }
        }
    }

    const subclassUnlockLevel = lowestLevel === 999 ? null : lowestLevel;
    const subclassLevelFeatures = result;

    return { subclassUnlockLevel, subclassLevelFeatures, subclassData };
}

function resolveClassFeatReference(
    text: string,
    feats: ClassFeatureDictionary | null,
    type: 'refClassFeature' | 'refSubclassFeature'
): { resolved: string; additionalEntries: Description[] } {
    const regex = new RegExp(`\\{#${type}\\s+([^}]+)\\}`, 'g');
    const matches = [...text.matchAll(regex)];

    const onlyOneReference = matches.length === 1;
    const trimmedText = text.trim();
    const trimmedMatch = onlyOneReference ? matches[0][0].trim() : '';
    const isPureReference = onlyOneReference && trimmedText === trimmedMatch;

    const isOnlyReferences =
        matches.length > 0 &&
        text
            .replace(regex, '')
            .trim()
            .replace(/^[•\s\r\n]+|[•\s\r\n]+$/g, '') === '';

    // Case 1: String with only a {#ref } and nothing else.
    if (isPureReference || isOnlyReferences) {
        const parts = matches[0][1].split('|').map((p) => p.trim());

        let name: string, className: string, source: string, _levelStr: string;
        let _subclassName: string | undefined, _subclassSource: string | undefined;

        if (type === 'refClassFeature') {
            [name, className, source, _levelStr] = parts;
        } else {
            [name, className, source, _subclassName, _subclassSource, _levelStr] = parts;
        }

        const featSource = source || 'PHB';
        const key = getKey(className, featSource);

        if (!feats || !feats[key]) {
            return { resolved: getKey(name, featSource), additionalEntries: [] };
        }

        const feat = feats[key].find((f) => f.name.trim().toLowerCase() === name.trim().toLowerCase());

        if (!feat?.descriptions) throw `Could not find ${type} for ${key}`;
        const descs = feat.descriptions.map((d) => ({ ...d }));

        if (descs[0].type !== DescriptionType.text) {
            throw new Error(`First class feat of ${text} does not start with a text.`);
        }

        const resolved = `__${getKey(name, featSource)}__: ${descs[0].value}`;
        const additionalEntries = descs.slice(1);
        return { resolved, additionalEntries };
    }

    // Case 2: Inline substitution (multiple references or formatting like bullets)
    const updatedText = text.replace(regex, (match, inner) => {
        const parts = inner.split('|').map((p: string) => p.trim());

        const [name, , source] = parts;
        const featSource = source || 'PHB';
        return getKey(name, featSource);
    });

    return { resolved: updatedText, additionalEntries: [] };
}

function resolveOptionalFeatReference(text: string): string {
    const updatedValue = text.replace(
        /\{#refOptionalfeature\s+([^|}]+)(?:\|([^}]+))?\}/g,
        (_, name: string, source?: string) => {
            const finalSource = source?.trim() || 'PHB';
            return `${name.trim()} (${finalSource})`;
        }
    );

    return updatedValue;
}

function resolveReference(
    text: string,
    classFeats: ClassFeatureDictionary | null,
    subclassFeats: ClassFeatureDictionary | null
): { resolved: string; additionalEntries: Description[] } {
    if (!text.includes(`{#`)) {
        return { resolved: text, additionalEntries: [] };
    }

    if (text.includes(`refClassFeature`)) {
        return resolveClassFeatReference(text, classFeats, 'refClassFeature');
    } else if (text.includes(`refSubclassFeature`)) {
        return resolveClassFeatReference(text, subclassFeats, 'refSubclassFeature');
    } else if (text.includes('refOptionalfeature')) {
        const resolved = resolveOptionalFeatReference(text);
        return { resolved, additionalEntries: [] };
    } else {
        throw `Unsupported text-description reference-type in: ${text}`;
    }
}

function resolveListReferences(
    list: List,
    classFeats: ClassFeatureDictionary | null,
    subclassFeats: ClassFeatureDictionary | null
): { resolved: List; additionalEntries: Description[] } {
    const resolved: List = { type: 'list', caption: list.caption, entries: [] };
    const additionalEntries: Description[] = [];

    if (!list.entries) {
        return { resolved, additionalEntries };
    }

    for (const subentry of list.entries) {
        if (typeof subentry === 'string') {
            const subresolved = resolveReference(subentry, classFeats, subclassFeats);
            resolved.entries.push(subresolved.resolved);
            additionalEntries.push(...subresolved.additionalEntries);
        } else {
            const subresolved = resolveListReferences(subentry, classFeats, subclassFeats);
            resolved.entries.push(subresolved.resolved);
            additionalEntries.push(...subresolved.additionalEntries);
        }
    }

    return { resolved, additionalEntries };
}

function resolveDescriptionReferences(
    entries: Description[],
    classFeats: ClassFeatureDictionary | null = null,
    subclassFeats: ClassFeatureDictionary | null = null
): Description[] {
    let resolvedEntries: Description[] = entries;

    while (resolvedEntries.some(containsUnresolvedReferences)) {
        const newResolvedEntries: Description[] = [];

        for (const entry of resolvedEntries) {
            // DescriptionText
            if (entry.type === DescriptionType.text) {
                const { resolved, additionalEntries } = resolveReference(entry.value, classFeats, subclassFeats);
                newResolvedEntries.push({ ...entry, value: resolved });
                newResolvedEntries.push(...additionalEntries);
            }
            // DescriptionTable
            else if (entry.type === DescriptionType.table) {
                newResolvedEntries.push(entry); // For now, tables don't have any references.
            }
            // DescriptionList
            else if (entry.type === DescriptionType.list) {
                const { resolved, additionalEntries } = resolveListReferences(entry.list, classFeats, subclassFeats);
                newResolvedEntries.push({ ...entry, list: resolved });
                newResolvedEntries.push(...additionalEntries);
            } else {
                throw `Could not resolve unsupported DescriptionType ${entry.type}`;
            }
        }

        resolvedEntries = newResolvedEntries;
    }

    // Validate the results to ensure no remaining references remain
    for (const resolvedEntry of resolvedEntries) {
        if (resolvedEntry.type === DescriptionType.text) {
            checkForDisallowedSymbols(resolvedEntry.value);
        } else if (resolvedEntry.type === DescriptionType.table) {
            continue; // Tables don't have references
        } else if (resolvedEntry.type === DescriptionType.list) {
            checkForDisallowedSymbols(flattenListEntries(resolvedEntry.list));
        } else {
            throw `Error: reference validation code for ${JSON.stringify(resolvedEntry)} not supported`;
        }
    }

    return resolvedEntries;
}

function classFeatsToParsedFeats(
    classFeats: ClassFeatureDictionary,
    subclassFeats: ClassFeatureDictionary
): ParsedFeat[] {
    const parsedFeats: ParsedFeat[] = [];
    /* 
    Blacklist for certain feats that are generic, repetitive, or not useful as individual feats.
    Users can still access this information when looking up classes, but can't directly look up these feats.
    */
    const blacklist: string[] = [
        'Ability Score Improvement', // Duplicate of standard feat.
        'Extra Attack', // Self-explanatory name, not unique between classes.
        'Subclass Feature', // Self-explanatory name, not unique between classes.
    ];

    function getClassFeatName(feat: ParsedClassFeature, isSubclassFeat: boolean): string {
        if (isSubclassFeat) return `${feat.name} (Lv. ${feat.level} ${feat.subclassName})`;
        return `${feat.name} (Lv. ${feat.level} ${feat.className})`;
    }

    for (const key in classFeats) {
        const feats = classFeats[key];
        for (const feat of feats) {
            if (!feat.descriptions) continue;
            if (blacklist.includes(feat.name)) continue;

            feat.descriptions = resolveDescriptionReferences(feat.descriptions, classFeats, subclassFeats);

            parsedFeats.push({
                name: getClassFeatName(feat, false),
                source: feat.source,
                url: getClassesUrl(feat.className, feat.classSource),
                type: `Lv. ${feat.level} ${feat.className} Class Feature`,
                prerequisite: feat.classKey,
                abilityIncrease: null,
                description: feat.descriptions,
                reprint: parseReprint(feat, 'TODO CLASS FEAT'),
            });
        }
    }

    for (const key in subclassFeats) {
        const feats = subclassFeats[key];
        for (const feat of feats) {
            if (!feat.descriptions) continue;
            if (blacklist.includes(feat.name)) continue;
            if (!feat.subclassName || !feat.subclassSource)
                throw `Subclass feat ${feat.name} does not have subclass name or source`;

            feat.descriptions = resolveDescriptionReferences(feat.descriptions, classFeats, subclassFeats);

            parsedFeats.push({
                name: getClassFeatName(feat, true),
                source: feat.source,
                url: getSubclassUrl(
                    feat.className,
                    feat.classSource,
                    feat.subclassName,
                    feat.subclassSource,
                    feat.level
                ),
                type: `Lv. ${feat.level} ${feat.subclassName} Subclass Feature`,
                prerequisite: feat.subclassKey ?? feat.classKey,
                abilityIncrease: null,
                description: feat.descriptions,
                reprint: parseReprint(feat, 'TODO CLASS FEAT'),
            });
        }
    }

    return parsedFeats;
}

function parseClassReference(reference: string): { name: string; source: string } {
    const [name, source = 'PHB'] = reference.split('|');
    return { name, source };
}

function getReskinReferences(cls: ClassBase | ReskinBaseClass): { name: string; source: string }[] {
    if (!('reskinOf' in cls) || !cls.reskinOf) return [{ name: cls.name, source: cls.source }];
    return cls.reskinOf.map(parseClassReference);
}

function getClassFeatures(data: Databank, cls: ClassBase | ReskinBaseClass): ClassFeatureDictionary {
    const isReskin = 'reskinOf' in cls;
    const classReferences = getReskinReferences(cls);
    const features: ClassFeature[] = data.classFeature.filter((c) => {
        return classReferences.some((reference) => {
            return getKey(reference.name, reference.source) === getKey(c.className, c.classSource);
        });
    });

    const dictionary: ClassFeatureDictionary = {};
    for (const featureData of features.sort(entrySort)) {
        const feature = parseClassFeature(featureData);
        if (isReskin) {
            feature.className = cls.name;
            feature.classSource = cls.source;
            feature.classKey = getKey(cls.name, cls.source);
        }
        if (!dictionary[feature.classKey]) dictionary[feature.classKey] = [];
        dictionary[feature.classKey].push(feature);
    }

    if (isReskin) {
        const reskinFeatures = data.classFeature.filter((c) => {
            return getKey(cls.name, cls.source) === getKey(c.className, c.classSource);
        });
        for (const featureData of reskinFeatures.sort(entrySort)) {
            const feature = parseClassFeature(featureData);
            if (!dictionary[feature.classKey]) dictionary[feature.classKey] = [];
            if (
                !dictionary[feature.classKey].some((existing) => {
                    return (
                        existing.name === feature.name &&
                        existing.level === feature.level &&
                        existing.source === feature.source
                    );
                })
            ) {
                dictionary[feature.classKey].push(feature);
            }
        }
    }

    return dictionary;
}

function getSubclasses(
    data: Databank,
    cls: ClassBase | ReskinBaseClass,
    subclassFeatures: ClassFeatureDictionary
): SubclassDictionary {
    const isReskin = 'reskinOf' in cls;
    const includedReferences =
        isReskin && cls.includeSubclassesFrom
            ? cls.includeSubclassesFrom.map(parseClassReference)
            : [{ name: cls.name, source: cls.source }];

    const subclasses = data.subclass
        .filter((s) => {
            if (isReskin) {
                return includedReferences.some((reference) => {
                    return (
                        s.className === reference.name &&
                        getKey(s.className, s.classSource ?? 'PHB') === getKey(reference.name, reference.source)
                    );
                });
            }
            const name = cls.name;
            const source = cls.source;
            if (source === 'PHB' && s.source === 'XPHB') return false; // Don't show 2024 subclasses on 2014 classes
            if (source === 'XPHB' && s.source === 'PHB') return false; // Don't show 2014 subclasses on 2024 classes
            if (source === 'TCE' && s.source === 'EFA') return false; // Don't mix Artificer TCE with EFA
            if (source === 'EFA' && s.source === 'TCE') return false; // Don't mix Artificer EFA with TCE
            return s.className === name;
        })
        .sort(entrySort);

    const dictionary: SubclassDictionary = {};
    for (let subclassData of subclasses) {
        subclassData = handleCopy(subclassData, data.subclass);
        if (isReskin) {
            subclassData = structuredClone(subclassData);
            subclassData.className = cls.name;
            subclassData.classSource = cls.source;
        }
        const subclass = parseSubclass(subclassData, subclassFeatures);
        const key = subclass.key;
        if (!dictionary[key]) dictionary[key] = subclass;
    }

    return dictionary;
}

function getClassSubclassFeatures(data: Databank, cls: ClassBase | ReskinBaseClass): ClassFeatureDictionary {
    const classReferences = getReskinReferences(cls);
    const subclassFeatures = data.subclassFeature
        .filter((sf) => {
            if ('reskinOf' in cls) {
                return classReferences.some((reference) => sf.className === reference.name);
            }
            // The source is not checked for normal classes for backward compatibility between editions.
            return sf.className === cls.name;
        })
        .sort(entrySort);

    const dictionary: ClassFeatureDictionary = {};
    for (const featureData of subclassFeatures) {
        const feature = parseClassFeature(handleCopy(featureData, data.subclassFeature));
        if ('reskinOf' in cls) {
            feature.className = cls.name;
            feature.classSource = cls.source;
            feature.classKey = getKey(cls.name, cls.source);
        }
        if (!dictionary[feature.classKey]) dictionary[feature.classKey] = [];
        dictionary[feature.classKey].push(feature);
    }

    return dictionary;
}

export function getClassesAndClassFeats(data: Databank): {
    classes: ParsedClass[];
    classFeats: ParsedFeat[];
} {
    const classFeats: ParsedFeat[] = [];
    const visitedFeats = new Set<string>();

    const allClasses = [...data.class, ...data.sidekick];
    const classes: ParsedClass[] = allClasses.map((cls) => {
        cls = handleCopy(cls, data.class) as ClassBase | ReskinBaseClass;
        const features = getClassFeatures(data, cls);
        const subclassFeatures = getClassSubclassFeatures(data, cls);
        const subclasses = getSubclasses(data, cls, subclassFeatures);
        const parsedFeats = classFeatsToParsedFeats(features, subclassFeatures);

        for (const feat of parsedFeats) {
            const key = getKey(feat.name, feat.source);
            if (!visitedFeats.has(key)) {
                visitedFeats.add(key);
                classFeats.push(feat);
            }
        }

        return parseClass(cls, features, subclassFeatures, subclasses);
    });

    return { classes: classes.sort(entrySort), classFeats: classFeats.sort(entrySort) };
}
