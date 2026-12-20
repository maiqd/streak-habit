using FluentValidation;

namespace Streak.Modules.Identity;

public sealed class EmailPasswordRequestValidator : AbstractValidator<EmailPasswordRequest>
{
    public EmailPasswordRequestValidator()
    {
        RuleFor(x => x.Email)
            .Cascade(CascadeMode.Stop)
            .NotEmpty().WithMessage(AuthConstants.EmailRequired)
            .EmailAddress().WithMessage(AuthConstants.InvalidEmail);
        RuleFor(x => x.Password)
            .Cascade(CascadeMode.Stop)
            .NotEmpty().WithMessage(AuthConstants.PasswordRequired)
            .MinimumLength(8).WithMessage(AuthConstants.PasswordTooShort);
    }
}
