'use strict';

jest.mock('../src/errors', () => ({
  CONFLICT: class ConflictError extends Error {},
}), { virtual: true });

const RegistrationService = require('../src/services/registrationService');

describe('RegistrationService', () => {
  it('trims a username before storing it', async () => {
    const db = {
      countAliasesForAddress: jest.fn().mockResolvedValue(0),
      createRegistration: jest.fn().mockResolvedValue(undefined),
    };
    const service = new RegistrationService(db);

    await expect(service.register(' alice ', 'GADDRESS')).resolves.toEqual({
      ok: true,
      already_registered: false,
    });

    expect(db.createRegistration).toHaveBeenCalledWith('alice', 'GADDRESS');
  });

  it('uses the trimmed username when resolving a concurrent duplicate', async () => {
    const db = {
      countAliasesForAddress: jest.fn().mockResolvedValue(0),
      createRegistration: jest.fn().mockRejectedValue({ code: 'P2002' }),
      getRegistration: jest.fn().mockResolvedValue({ address: 'GADDRESS' }),
    };
    const service = new RegistrationService(db);

    await expect(service.register(' alice ', 'GADDRESS')).resolves.toEqual({
      ok: true,
      already_registered: true,
    });

    expect(db.getRegistration).toHaveBeenCalledWith('alice');
  });
});
