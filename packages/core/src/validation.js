// Validation schemas and middleware for strict API input validation
// Usage: import { validationSchemas, createValidationMiddleware } from '@runtime-grid/core';

import Joi from 'joi';

export const validationSchemas = {
    createWorkflow: Joi.object({
        type: Joi.string()
            .valid('balance_check', 'credit_check', 'transaction.submit')
            .required()
            .messages({ 'any.only': 'Invalid workflow type' }),
        accountId: Joi.string().uuid().allow(null).optional(),
        amountCents: Joi.number()
            .integer()
            .positive()
            .required()
            .messages({ 'number.positive': 'Amount must be positive' }),
        merchant: Joi.string().max(255).required(),
        scenario: Joi.string().optional(),
        senderId: Joi.string().required()
    }),

    submitIntent: Joi.object({
        workflowId: Joi.string().uuid().required(),
        type: Joi.string()
            .valid('transaction.submit', 'balance_check', 'credit_check', 'review_action', 'override')
            .required(),
        payload: Joi.object().default({})
    }),

    addNote: Joi.object({
        workflowId: Joi.string().uuid().required(),
        message: Joi.string().min(1).max(1000).required(),
        authorId: Joi.string().required()
    }),

    manualDecision: Joi.object({
        workflowId: Joi.string().uuid().required(),
        status: Joi.string().valid('approved', 'rejected').required(),
        reason: Joi.string().max(500).optional(),
        decidedBy: Joi.string().required()
    })
};

export function createValidationMiddleware(schema) {
    return (req, res, next) => {
        const { error, value } = schema.validate(req.body, {
            abortEarly: false,
            stripUnknown: true
        });

        if (error) {
            return res.status(400).json({
                error: 'Validation failed',
                details: error.details.map(err => ({
                    path: err.path.join('.'),
                    message: err.message,
                    type: err.type
                }))
            });
        }

        req.validatedBody = value;
        next();
    };
}

export function validateInput(data, schema) {
    const { error, value } = schema.validate(data, {
        abortEarly: false,
        stripUnknown: true
    });

    if (error) {
        const errors = error.details.map(err => ({
            path: err.path.join('.'),
            message: err.message
        }));
        throw new Error(JSON.stringify(errors));
    }

    return value;
}
