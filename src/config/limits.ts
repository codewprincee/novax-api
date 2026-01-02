export const PLAN_LIMITS = {
    free: {
        postsPerMonth: 10,
        aiGenerationsPerMonth: 5,
        socialAccounts: 2,
        templates: 5,
    },
    starter: {
        postsPerMonth: 50,
        aiGenerationsPerMonth: 25,
        socialAccounts: 3,
        templates: 20,
    },
    creator: {
        postsPerMonth: 100,
        aiGenerationsPerMonth: 200,
        socialAccounts: 5,
        templates: 50,
    },
    pro: {
        postsPerMonth: 500,
        aiGenerationsPerMonth: 1000,
        socialAccounts: 15,
        templates: 100,
    },
    agency: {
        postsPerMonth: -1, // unlimited
        aiGenerationsPerMonth: -1, // unlimited
        socialAccounts: -1, // unlimited
        templates: -1, // unlimited
    },
};
