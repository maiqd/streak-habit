using FluentValidation;

namespace Streak.Modules.Identity;

public sealed class EmailPasswordRequestValidator : AbstractValidator<EmailPasswordRequest>
{
    public EmailPasswordRequestValidator()
    {
        RuleFor(x => x.Email).NotEmpty();
        RuleFor(x => x.Email).EmailAddress().WithMessage(AuthConstants.InvalidEmail);
        RuleFor(x => x.Password).MinimumLength(8).WithMessage(AuthConstants.PasswordTooShort);
    }
}