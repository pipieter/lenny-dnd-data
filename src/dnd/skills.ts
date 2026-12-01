import { Databank } from '../data';
import { ReprintData, parseAbilityScore, parseReprint } from '../parse/base';
import { Description, parseDescriptions } from '../parse/description';

export interface ParsedSkill {
    name: string;
    source: string;
    ability: string;
    description: Description[];
    reprint: ReprintData | null;
}

export function getSkills(data: Databank): ParsedSkill[] {
    return data.skill.map((skill) => {
        return {
            name: skill.name,
            source: skill.source,
            ability: parseAbilityScore(skill.ability),
            description: skill.entries ? parseDescriptions('', skill.entries) : [],
            reprint: parseReprint(skill, null),
        };
    });
}
